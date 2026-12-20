import type { ArchiveQuery, HistoryEntry, HistoryHost, HistoryKind, HistoryRoom, RoomEvent, TimelineQuery } from './v2.js'

function refuse(code:string): never { throw Object.assign(new Error(code), {code}) }

/** Deterministic panel fixture. Its public timeline never retains live cards, draft text or RPC handles. */
export class MockHistory implements HistoryHost {
  private readonly entries=new Map<string,HistoryEntry[]>()
  private readonly archived:HistoryRoom[]=[]
  private readonly pages=new Map<string,{scope:string;after:number;through:number}>()
  private tick=Date.UTC(2026,0,1)

  track(room:string) {
    const rows:HistoryEntry[]=[]
    const roots=new Map<string,string>()
    const seen=new Set<string>()
    this.entries.set(room,rows)
    const enter=(kind:HistoryKind,ref:Partial<HistoryEntry>)=>{
      rows.push({...ref,roomEventSeq:rows.length+1,kind,recordedAt:new Date(++this.tick).toISOString()})
    }
    return (event:RoomEvent)=>{
      if(event.type==='message'){
        const message=event.message
        const source=message.source
        const rootMessageId=source?roots.get(source.messageId):message.id
        if(rootMessageId)roots.set(message.id,rootMessageId)
        const sender=message.from.kind==='member'?'@'+message.from.handle:(message.from.name??'User')
        enter(source?'message.final':'message.user',{
          rootMessageId,messageId:message.id,taskId:source?.taskId,executionId:source?.executionId,
          message:{text:message.text,seq:message.seq,sender,createdAt:message.createdAt,replyTo:source?.messageId,
            ...(message.singleRound && {singleRound:true as const}),
            ...(message.delegationBlocked && {delegationBlocked:true as const})},
        })
      }
      if(event.type==='delivery'){
        const d=event.delivery
        const ref={rootMessageId:roots.get(d.messageId),messageId:d.messageId,memberName:d.name,
          memberId:d.memberId,taskId:d.id,executionId:d.executionId??undefined,groupId:d.groupId,segmentIds:d.segmentIds}
        const key=JSON.stringify([d.id,d.executionId,d.state,d.control?.revision])
        if(!seen.has(key)){
          seen.add(key)
          const kind:HistoryKind=d.state==='accepted'?'task.queued':d.state==='running'?'execution.accepted':
            d.state==='replied'?'execution.completed':d.state==='failed'?'execution.failed':'execution.cancelled'
          enter(kind,ref)
        }
        for(const card of d.interactions??[]){
          const id=card.interactionId+'/'+card.state
          if(seen.has(id))continue
          seen.add(id)
          if(card.state==='pending'||card.state==='submitted')enter(card.state==='pending'?
            card.kind==='input'?'interaction.input':'interaction.approval':'interaction.submitted',
          {...ref,interactionId:card.interactionId})
        }
      }
    }
  }

  archive(id:string,name:string){
    const archivedAt=new Date(++this.tick).toISOString()
    this.archived.push({id,name,archivedAt})
    const rows=this.entries.get(id)!
    rows.push({kind:'room.archived',recordedAt:archivedAt,roomEventSeq:rows.length+1})
  }

  private slice<T>(scope:string,input:ArchiveQuery,all:T[],high:number){
    const limit=input.limit??40
    if(!Number.isSafeInteger(limit)||limit<1||limit>100)refuse('invalid-request')
    const cursor=input.page?this.pages.get(input.page):undefined
    if(input.page&&cursor?.scope!==scope)refuse('stale-page')
    const after=cursor?.after??0
    const through=cursor?.through??high
    const items=structuredClone(all.slice(after,after+limit))
    if(after+items.length>=all.length)return {items,through}
    const next='history-'+(this.pages.size+1)
    this.pages.set(next,{scope,through,after:after+items.length})
    return {items,through,next}
  }

  async listArchives(input: ArchiveQuery) {
    const max=input.page?this.pages.get(input.page)?.through:undefined
    const rows=this.archived.slice(0,max).reverse()
    const result=this.slice('archives',input,rows,rows.length)
    return {version:2 as const,ok:true as const,rooms:result.items,...(result.next&&{next:result.next})}
  }

  async getTimeline(input: TimelineQuery) {
    const {room,rootMessageId,taskId,view='events'}=input
    if(rootMessageId&&taskId)refuse('invalid-request')
    const all=this.entries.get(room)??refuse('unknown-room')
    const through=input.page?this.pages.get(input.page)?.through??0:all.length
    const matches=all.filter(r=>r.roomEventSeq<=through&&(!rootMessageId||r.rootMessageId===rootMessageId)&&
      (!taskId||r.taskId===taskId)&&(view==='events'||!!r.message))
    return {version:2 as const,ok:true as const,room,...this.slice(JSON.stringify([room,view,rootMessageId,taskId]),input,matches,through)}
  }
}
