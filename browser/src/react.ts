/** React comes from the host module table. Bind it once, inside the lazy factory. */
import type * as ReactNamespace from 'react'
import type { JSX } from 'react'

export type ReactModule = typeof ReactNamespace
export type ReactElement = ReactNamespace.ReactElement
export type ReactNode = ReactNamespace.ReactNode
export type RefObject<T> = ReactNamespace.RefObject<T>
export type IntrinsicProps<K extends keyof JSX.IntrinsicElements> = JSX.IntrinsicElements[K] & Record<`data-${string}`, string | undefined>

type Hooks = Pick<ReactModule, 'useCallback' | 'useEffect' | 'useId' | 'useLayoutEffect' | 'useMemo' | 'useReducer' | 'useRef' | 'useState' | 'useSyncExternalStore'>

/** Throws when a component renders before the plugin factory bound React. */
function unbound(): never {
  throw new Error('dsh-harness-room: React is not bound; call bindReact() inside the module factory')
}

let current: ReactModule | undefined

/** Function components and fragments. */
export let h: typeof ReactNamespace.createElement = unbound as typeof ReactNamespace.createElement
export let Fragment: typeof ReactNamespace.Fragment = unbound as unknown as typeof ReactNamespace.Fragment
export let hooks: Hooks = {
  useCallback: unbound, useEffect: unbound, useId: unbound, useLayoutEffect: unbound, useMemo: unbound,
  useReducer: unbound, useRef: unbound, useState: unbound, useSyncExternalStore: unbound,
} as Hooks

/** Intrinsic elements with their own attribute types, so event targets keep their element type. */
export function el<K extends keyof JSX.IntrinsicElements>(
  type: K,
  props?: IntrinsicProps<K> | null,
  ...children: ReactNode[]
): ReactElement {
  if (current === undefined) unbound()
  return current.createElement(type, props as never, ...children)
}

export function bindReact(value: ReactModule): void {
  current = value
  h = value.createElement
  Fragment = value.Fragment
  hooks = {
    useCallback: value.useCallback, useEffect: value.useEffect, useMemo: value.useMemo,
    useId: value.useId, useLayoutEffect: value.useLayoutEffect,
    useReducer: value.useReducer, useRef: value.useRef, useState: value.useState, useSyncExternalStore: value.useSyncExternalStore,
  }
}
