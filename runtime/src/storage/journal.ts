import type { EventRef, ExecutionWrite, JournalBatch, RoomJournalState, StoredTask } from '../contracts/journal.js'
import type { HistoryKind } from '../contracts/history.js'
import { validateTask } from './records.js'
import { requireStorage } from './files.js'
import type { Sql } from './sql.js'

export function event(db: Sql, room: string, kind: HistoryKind, ref: EventRef = {}, recorded = new Date().toISOString()) {
  const n = db.number('UPDATE rooms SET event_seq=event_seq+1 WHERE room=? RETURNING event_seq', room)
  const detail = kind === 'message.legacy' ? 'legacy' : ref.execution ? db.get<{ level: string }>(`SELECT CASE
    WHEN e.native_turn IS NOT NULL THEN 'turn_mapped'
    WHEN json_extract(b.ref,'$.sessionId') IS NOT NULL THEN 'session_only'
    ELSE 'unavailable' END AS level FROM executions e JOIN bindings b ON b.binding=e.binding
    WHERE e.room=? AND e.execution=?`, room, ref.execution)?.level : undefined
  db.run(`INSERT INTO events(room,n,recorded,kind,root,msg,task,execution,interaction,member,detail)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`, room, n, recorded, kind, ref.root ?? null, ref.msg ?? null,
    ref.task ?? null, ref.execution ?? null, ref.interaction ?? null, ref.member ?? null, detail ?? null)
}

export function storeTask(db: Sql, room: string, job: StoredTask) {
  const d = job.delivery
  requireStorage(d.roomId === room && !d.partial && !d.interactions && !d.progress, 'invalid-record')
  const updated = db.run(`INSERT INTO deliveries(room,task,msg,group_id,member,root,ticket,state,execution,payload)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(task) DO UPDATE SET ticket=excluded.ticket,state=excluded.state,
    execution=excluded.execution,payload=excluded.payload
    WHERE deliveries.room=excluded.room AND deliveries.member=excluded.member AND deliveries.msg=excluded.msg
      AND deliveries.group_id=excluded.group_id AND deliveries.root IS excluded.root`,
    room, d.id, d.messageId, d.groupId, d.memberId, job.root ?? null, job.ticket, d.state, d.executionId, JSON.stringify(job))
  requireStorage(updated === 1, 'invalid-record')
}

interface Prior {
  task: string
  member: string
  owner: string
  phase: string
  admission: string | null
  binding: string
}

export function storeExecution(db: Sql, room: string, owner: string, e: ExecutionWrite) {
  const prior = db.get<Prior>('SELECT * FROM executions WHERE room=? AND execution=?', room, e.execution)
  const binding = db.get<{ binding: string }>(
    'SELECT binding FROM bindings WHERE room=? AND member=? AND ended_at IS NULL', room, e.member)?.binding
  requireStorage(binding, 'invalid-record')
  if (prior) {
    requireStorage(prior.member === e.member && prior.task === e.task, 'revision-conflict')
    if (e.phase === 'prepared') {
      requireStorage(prior.phase === 'busy' || prior.phase === 'prepared', 'revision-conflict')
    } else if (e.phase === 'released') {
      requireStorage(['interrupted', 'prepared', 'busy'].includes(prior.phase), 'revision-conflict')
      // A later host abandoning an interrupted turn must not replace its original execution evidence.
      db.run("UPDATE executions SET phase='released' WHERE execution=?", e.execution)
      return
    } else if (e.phase === 'settled' && (prior.phase === 'busy' || prior.phase === 'prepared') &&
        (e.outcome === 'cancelled' || (e.outcome === 'failed' && e.workspaceUnavailable))) {
      // Cancellation and workspace checks can finish an unadmitted job without a new grant.
      requireStorage(!e.needsAck, 'revision-conflict')
      db.run("UPDATE executions SET phase='settled',outcome=?,ended=?,signature=? WHERE execution=?",
        e.outcome, e.ended, e.signature ?? null, e.execution)
      return
    } else {
      requireStorage(prior.owner === owner && prior.admission === (e.admission ?? null) &&
        !['settled', 'released', 'interrupted'].includes(prior.phase), 'revision-conflict')
    }
  }
  db.run(`INSERT INTO executions(room,task,member,execution,attempt,binding,owner,admission,
      server_generation,session_generation,native_turn,phase,outcome,ack,started,ended,signature)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(execution) DO UPDATE SET
      owner=excluded.owner,admission=excluded.admission,server_generation=excluded.server_generation,
      session_generation=excluded.session_generation,native_turn=COALESCE(excluded.native_turn,executions.native_turn),
      phase=excluded.phase,outcome=COALESCE(excluded.outcome,executions.outcome),
      ack=CASE WHEN excluded.ack='pending' THEN 'pending' ELSE executions.ack END,
      started=COALESCE(excluded.started,executions.started),ended=excluded.ended,
      signature=COALESCE(excluded.signature,executions.signature)`,
    room, e.task, e.member, e.execution,
    prior ? e.attempt : db.number('SELECT coalesce(max(attempt),0)+1 FROM executions WHERE task=?', e.task),
    prior?.binding ?? binding, owner, e.admission ?? null,
    e.serverGeneration ?? null, e.sessionGeneration ?? null, e.nativeTurn ?? null, e.phase, e.outcome ?? null,
    e.needsAck ? 'pending' : 'none', e.started, e.ended, e.signature ?? null)
}

export function writeChanges(db: Sql, room: string, batch: JournalBatch) {
  for (const b of batch.budget) {
    const changed = db.run(`INSERT INTO budgets VALUES(?,?,?) ON CONFLICT(room,root) DO UPDATE
      SET remaining=excluded.remaining WHERE budgets.remaining>=excluded.remaining`, room, b.root, b.remaining)
    requireStorage(changed === 1, 'revision-conflict')
  }
  for (const job of batch.tasks) storeTask(db, room, job)
  for (const e of batch.executions) storeExecution(db, room, batch.owner, e)
  for (const c of batch.cards) {
    const count = db.run(`INSERT INTO interactions(room,execution,interaction,kind,state,revision,decision)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(room,interaction) DO UPDATE SET state=excluded.state,
      revision=excluded.revision,decision=COALESCE(interactions.decision,excluded.decision)
      WHERE interactions.execution=excluded.execution AND interactions.kind=excluded.kind
        AND interactions.revision<excluded.revision AND interactions.state NOT IN ('expired','resolved')
        AND (excluded.decision IS NULL OR interactions.decision IS NULL)`,
      room, c.executionId, c.interactionId, c.kind, c.state, c.revision, c.decision ?? null)
    requireStorage(count === 1, 'revision-conflict')
  }
  for (const receipt of batch.receipts) {
    db.run('INSERT INTO commands VALUES(?,?,?,?,?)', room, receipt.actor, receipt.request, receipt.digest, receipt.msg)
  }
  for (const entry of batch.events) event(db, room, entry.kind, entry, entry.recorded)
  for (const ack of batch.acks) {
    const ref = db.get<EventRef>(`SELECT d.root,d.msg,d.task,d.member,e.execution FROM deliveries d JOIN executions e
      ON d.task=e.task WHERE e.room=? AND e.execution=? AND e.owner=? AND e.ack='pending'`,
      room, ack.execution, batch.owner)
    if (!ref) continue
    db.run('UPDATE executions SET ack=? WHERE execution=?', ack.status, ack.execution)
    event(db, room, `ack.${ack.status}`, ref)
  }
}

export function loadJournal(db: Sql, room: string): RoomJournalState {
  const tasks = db.all<{ payload: string; task: string; member: string; state: string; ticket: number; root: string | null;
      execution: string | null; phase: string | null; msg: string; group_id: string }>(`SELECT d.*,e.phase FROM deliveries d
      LEFT JOIN executions e ON d.execution=e.execution WHERE d.room=? ORDER BY d.ticket`, room)
    .map(row => {
      const job = validateTask(row.payload)
      const d = job.delivery
      requireStorage(d.id === row.task && d.memberId === row.member && d.roomId === room && d.messageId === row.msg &&
        d.groupId === row.group_id && d.state === row.state && d.executionId === row.execution && job.ticket === row.ticket &&
        (job.root ?? null) === row.root && (job.phase ?? null) === row.phase, 'invalid-record')
      return job
    })
  return {
    tasks,
    budget: db.all('SELECT root,remaining FROM budgets WHERE room=?', room),
    receipts: db.all('SELECT actor,request,digest,msg FROM commands WHERE room=?', room),
  }
}
