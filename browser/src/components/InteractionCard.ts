import { createRequestId } from '../request-id.js'
import { el, hooks, type ReactElement } from '../react.js'
import { t } from '../locale.js'
import { errorCode, type Answer, type Interaction, type ResponseInput } from '../types.js'
import type { Display } from './TaskProgress.js'

function approvalScope(scope: string): ReactElement {
  const start = scope.indexOf('\n')
  if (scope.startsWith('Run command · ') && start !== -1) {
    return el('span', { className: 'sqr-command-review' },
      el('span', null, t('interaction.cwd'), ' · ', el('code', { dir: 'ltr' }, scope.slice('Run command · '.length, start))),
      el('strong', null, t('interaction.command')),
      el('code', { dir: 'ltr', className: 'sqr-command-text', tabIndex: 0 }, scope.slice(start + 1)))
  }
  return el('span', { dir: 'auto', className: 'sqr-approval-scope' }, scope
    .replace(/^Read via directory link · /, () => t('interaction.linkedRead') + ' · ')
    .replace(/^Edit via directory link · /, () => t('interaction.linkedEdit') + ' · ')
    .replace(/^Tool · /, () => t('interaction.tool') + ' · ')
    .replace(/\nWorking directory · /, () => '\n' + t('interaction.cwd') + ' · '))
}

/** A controlled answer is never passed through the composer or stored as a room draft. */
export function InteractionCard({ room, card, display }: {
  room: string; card: Interaction; display: Display
}): ReactElement {
  const { useState, useRef, useEffect } = hooks
  const [values,setValues] = useState<Record<string,string>>({})
  const [notice,setNotice] = useState<string | null>(null)
  const submitting = useRef(false)
  const live = useRef(true)
  const { streamId,respond } = display
  const allowed = !!respond && !!streamId && display.online && card.state === 'pending' && card.allowedActions.includes('respond')
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  useEffect(() => {
    if (!allowed) setValues({})
  }, [allowed])
  const submit = async (decision?: 'allow_once' | 'deny'): Promise<void> => {
    if (!allowed || !respond || !streamId || submitting.current) return
    const input = { room, streamId, requestId:createRequestId(), expectedRevision:card.revision,
      memberId:card.memberId, taskId:card.taskId, executionId:card.executionId, interactionId:card.interactionId }
    let request:ResponseInput
    if (card.kind === 'approval') {
      if (!decision || !card.options.includes(decision)) return
      request={ ...input, kind:'approval',decision }
    } else {
      const answers: Answer[]=[]
      for (const q of card.questions) {
        const value=values[q.questionId]
        if (!value?.trim()) return
        answers.push(q.format === 'choice' ? { questionId:q.questionId, optionId:value } : { questionId:q.questionId,text:value })
      }
      request={ ...input,kind:'input',answers }
    }
    submitting.current=true
    setNotice(t('interaction.submitting'))
    setValues({})
    try {
      await respond(request)
    } catch (cause) {
      if (!live.current) return
      const code=errorCode(cause)
      setNotice(t(code==='interaction-handled' || code==='interaction-expired' || code==='stale-execution'
        ? 'interaction.expired' : 'interaction.unknown'))
    } finally {
      if (live.current) display.reload?.()
    }
  }
  const sending=notice!==null
  return el('span', { className:'sqr-interaction', 'data-interaction':card.interactionId },
    el('span',{className:'sqr-between'},
      el('strong',null,t('interaction.'+card.kind)+' · '+card.title),
      el('span',{role:'status'},card.state==='pending' && notice ? notice : t('interaction.'+card.state))),
    card.kind==='approval' ? approvalScope(card.scope) : null,
    allowed && !sending ? card.kind==='approval'
      ? el('span',{className:'sqr-actions'},card.options.map(option=>el('button',{
        key:option, type:'button', className:option==='allow_once'?'sqr-button':'sqr-ghost-button',
        'data-action':option, onClick:()=>{void submit(option)},
      },t('interaction.'+option))))
      : el('span',{className:'sqr-questions'},
        card.questions.map(q=>el('label',{className:'sqr-field',key:q.questionId},
          el('span',{dir:'auto'},q.prompt),
          q.format==='choice'
            ? el('select',{className:'sqr-input', value:values[q.questionId]??'',
              onChange:event=>setValues({...values,[q.questionId]:event.target.value})},
            el('option',{value:''},t('interaction.choose')),
            q.options.map(o=>el('option',{key:o.id,value:o.id},o.label)))
            : el('textarea',{className:'sqr-textarea',value:values[q.questionId]??'',autoComplete:'off',
              maxLength:q.maxLength, onChange:event=>setValues({...values,[q.questionId]:event.target.value})}))),
        el('button',{type:'button',className:'sqr-button','data-action':'answer',onClick:()=>{void submit()},
          disabled:card.questions.some(q=>!values[q.questionId]?.trim())},t('interaction.answer')))
      : null,
    sending && card.state==='pending' ? el('button',{type:'button',className:'sqr-action',onClick:()=>display.reload?.()},t('monitor.refresh')) : null)
}
