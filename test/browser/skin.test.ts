import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultSources } from '../../browser/src/host/sources.js'
import { withOrchestration } from '../../contracts/room-ui/mock-orchestration.js'
import { createMockPanelHost } from '../../contracts/room-ui/mock-panel.js'
import { click, typeInto } from './harness.js'
import { mount } from './mount.js'

test('skin sliders update the room in place without making overlays or message text translucent', async t => {
  const host = withOrchestration(createMockPanelHost(), 'approval')
  const { page } = await mount(defaultSources(host))
  t.after(() => page.unmount())
  const room = page.container
  const get = (selector: string) => room.querySelector<HTMLElement>(selector)!
  const style = (selector: string) => window.getComputedStyle(get(selector))
  const action = (name: string) => click(get('[data-action="' + name + '"]'))
  const skin = room.style
  skin.cssText = `
    --dsw-alias-bg-base: #09090c05; --dsw-alias-bg-layer-1: #14141985; --dsw-alias-bg-layer-2: #1f1f2694;
    --dsw-alias-label-primary: #fff; --dsw-alias-brand-primary: #e7b44e; --dsw-specific-input-major: #14141985;
    --dsw-skin-scrim: 0.4; --dsh-input-card-blur: 20px; --dsh-skin-bubble-alpha: 0.75; --dsh-skin-bubble-blur: 15px;
  `
  const original = style('.sqr-mine').backgroundColor
  room.setAttribute('data-dsh-skin', 'test')
  assert.match(style('.sqr-root').backgroundColor, /\/ 0\.4\)$/)
  assert.equal(style('.sqr-composer').backdropFilter, 'blur(20px)')
  for (const message of room.querySelectorAll('.sqr-message')) {
    const bubble = window.getComputedStyle(message)
    assert.match(bubble.backgroundColor, /\/ 0\.75\)$/)
    assert.equal(bubble.backdropFilter, 'blur(15px)')
    assert.equal(bubble.opacity, '1')
  }
  skin.setProperty('--dsw-skin-scrim', '0')
  skin.setProperty('--dsh-skin-bubble-alpha', '0')
  skin.setProperty('--dsh-skin-bubble-blur', '0px')
  skin.setProperty('--dsh-input-card-blur', '5px')
  assert.match(style('.sqr-root').backgroundColor, /\/ 0\)$/)
  assert.match(style('.sqr-coordinator').backgroundColor, /\/ 0\)$/)
  assert.equal(style('.sqr-mine').backdropFilter, 'blur(0px)')
  assert.equal(style('.sqr-composer').backdropFilter, 'blur(5px)')

  const opaque = (selector: string) => assert.match(style(selector).backgroundColor, /^color\(srgb [\d. ]+\)$/, selector)
  await action('review-plan')
  opaque('.sqr-plan-side')
  opaque('.sqr-plan-question')
  opaque('.sqr-plan-card')
  await action('tab-settings')
  opaque('.sqr-plan-settings .sqr-input')
  opaque('.sqr-plan-settings > .sqr-plan-buttons')
  await action('disable-coordinator')
  opaque('.sqr-plan-settings > .sqr-plan-confirm')
  assert.equal(style('.sqr-plan-settings > .sqr-plan-confirm').position, 'sticky')
  assert.equal(style('.sqr-plan-settings > .sqr-plan-buttons').display, 'none')
  await click(get('.sqr-plan-confirm .sqr-ghost-button'))
  assert.equal(style('.sqr-plan-settings > .sqr-plan-buttons').display, 'flex')
  await action('close-plans')
  await typeInto(get('.sqr-editor'), '@')
  opaque('.sqr-options')
  room.removeAttribute('data-dsh-skin')
  assert.equal(style('.sqr-mine').backgroundColor, original)
  assert.equal(style('.sqr-composer').backdropFilter, 'none')
})
