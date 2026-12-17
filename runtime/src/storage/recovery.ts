import type { Delivery } from '../contracts/room.js'
import type { StoredMember } from '../contracts/storage.js'
import { validateTask } from './records.js'
import type { EventRef } from '../contracts/journal.js'
import type { Sql } from './sql.js'
import { requireStorage } from './files.js'
import { event, storeExecution, storeTask } from './journal.js'

interface Target {
  room: string
  member: string
  task: string
  execution: string
  phase: string
  msg: string
  root: string | null
  payload: string
}
function ref(row: Target): EventRef {
  return { member:row.member, task:row.task, execution:row.execution, msg:row.msg, root:row.root ?? undefined }
}

/** Carry forward only V2's explicit pending marker. A submitted message alone proves no admission. */
export function importFence(db: Sql, room: string, member: StoredMember) {
  const pending = member.pending
  if (!pending?.executionId) return
  const d: Delivery = { ...pending, state:'failed', error:'interrupted', outcome:'interrupted', partial:'' }
  const execution = pending.executionId
  storeTask(db,room,{ delivery:d, attempts:[], ticket:0, revision:0, phase:'interrupted', retiredInput:true })
  storeExecution(db,room,'legacy',{ execution, member:member.id, task:d.id, phase:'interrupted',
    attempt:1, started:d.startedAt, ended:d.completedAt, outcome:'interrupted' })
  event(db,room,'execution.interrupted',{ member:member.id, msg:d.messageId, task:d.id, execution })
}

function orphanedCards(db: Sql, room: string) {
  const cards = db.all<Target & {interaction:string;state:string}>(`SELECT i.interaction,i.state,e.execution,
    d.member,d.room,d.task,d.root,d.msg FROM interactions i JOIN executions e ON e.execution=i.execution
    JOIN deliveries d ON d.task=e.task WHERE i.room=? AND i.state IN ('pending','submitting','submitted')`, room)
  for (const row of cards) {
    const state = row.state === 'pending' ? 'expired' : 'unknown'
    db.run('UPDATE interactions SET state=?,revision=revision+1 WHERE room=? AND interaction=?',state,room,row.interaction)
    event(db,room,`interaction.${state}`,{ ...ref(row), interaction:row.interaction })
  }
}

/** Run while the directory lease is held, before mounting any room or calling a backend. */
export function reconcile(db: Sql, only?: string) {
  db.transaction(() => {
    for (const { room } of db.all<{room:string}>(
      'SELECT room FROM rooms WHERE archived_at IS NULL AND (? IS NULL OR room=?)',only??null,only??null)) {
      orphanedCards(db,room)
      const pending = db.all<Target>(`SELECT d.room,d.member,d.task,d.msg,d.root,d.payload,e.execution,e.phase
        FROM executions e JOIN deliveries d ON e.task=d.task WHERE e.room=? AND e.ack='pending'`,room)
      for (const row of pending) {
        db.run("UPDATE executions SET ack='detached' WHERE execution=?",row.execution)
        event(db,room,'ack.detached',ref(row))
      }
      const active = db.all<Target>(`SELECT d.room,d.member,d.task,d.msg,d.root,d.payload,e.execution,e.phase
        FROM deliveries d JOIN executions e ON e.execution=d.execution AND d.task=e.task
        WHERE d.room=? AND e.phase IN ('prepared','intent','accepted','cancelling')`,room)
      for (const row of active) {
        const task = validateTask(row.payload)
        const d = task.delivery
        requireStorage(d.executionId === row.execution && d.memberId === row.member && d.id === row.task, 'invalid-record')
        if (row.phase === 'prepared') {
          // The pre-dispatch barrier did not commit. Preserve the ID and original queue ticket.
          if (d.state !== 'accepted') {
            d.state = 'accepted'
            d.startedAt = null
            task.revision++
            storeTask(db,room,task)
          }
          continue
        }
        const member = db.get<{settings:string}>('SELECT settings FROM members WHERE room=? AND member=? AND removed_at IS NULL',
          room,row.member)
        requireStorage(member,'invalid-record')
        const stored = JSON.parse(member.settings) as StoredMember
        requireStorage(stored.binding?.interruptedExecutionId === row.execution &&
          stored.pending?.executionId === row.execution, 'invalid-record')
        const now = Date.now()
        Object.assign(d,{ state:'failed', outcome:'interrupted', error:'interrupted', completedAt:now, partial:'' })
        task.phase='interrupted'
        task.revision++
        task.attempts.push({ executionId:row.execution, outcome:'interrupted', startedAt:d.startedAt??now,
          completedAt:now, error:'interrupted' })
        stored.pending=d
        db.run("UPDATE executions SET phase='interrupted',outcome='interrupted',ended=? WHERE execution=?",now,row.execution)
        db.run('UPDATE members SET settings=? WHERE member=?',JSON.stringify(stored),row.member)
        storeTask(db,room,task)
        event(db,room,'execution.interrupted',ref(row))
      }
    }
  })
}

/** Called inside the final archive/removal transaction. There can be no live execution at this boundary. */
export function cancelWaiting(db: Sql, room: string, member?: string) {
  const id = member ?? null
  requireStorage(!db.number(`SELECT count(*) FROM executions WHERE room=? AND (? IS NULL OR member=?)
    AND phase IN ('intent','accepted','cancelling','interrupted')`,room,id,id),'revision-conflict')
  for (const row of db.all<{payload:string}>(`SELECT payload FROM deliveries WHERE room=? AND state='accepted'
      AND (? IS NULL OR member=?) ORDER BY ticket`,room,id,id)) {
    const task=validateTask(row.payload)
    const d=task.delivery
    const now=Date.now()
    if(d.executionId){
      db.run("UPDATE executions SET phase='settled',outcome='cancelled',ended=? WHERE execution=?",now,d.executionId)
      task.phase='settled'
    }
    Object.assign(d,{state:'cancelled',outcome:'cancelled',completedAt:now})
    task.revision++
    task.retiredInput=true
    storeTask(db,room,task)
    event(db,room,'task.cancelled',{task:d.id,member:d.memberId,root:task.root,msg:d.messageId,execution:d.executionId??undefined})
  }
}
