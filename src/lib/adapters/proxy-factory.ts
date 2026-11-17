import type { Component } from 'svelte';
import ProxyNode, { type ProxyNodeProps } from '../components/ProxyNode.svelte';
import type { EngineId } from '../core/types.js';

export type DynamicProxyElementProps = Omit<ProxyNodeProps, 'engine' | 'proxyClass'>;

export type DynamicProxyNamespace<K extends string> = {
	readonly [P in K]: Component<DynamicProxyElementProps>;
} & {
	readonly [key: string]: Component<DynamicProxyElementProps>;
};

/**
 * Layer 1 Dynamic Proxy Generator.
 * Maps any `<Engine.ClassName />` dynamically to a reactive Svelte 5 component
 * while preserving reactive Svelte 5 getter descriptors on props.
 */
export function createProxyNamespace<K extends string>(
	engineId: EngineId
): DynamicProxyNamespace<K> {
	const cache = new Map<string, Component<DynamicProxyElementProps>>();

	return new Proxy({} as DynamicProxyNamespace<K>, {
		get(_target, prop) {
			if (typeof prop !== 'string') return undefined;
			const existing = cache.get(prop);
			if (existing) return existing;

			const component = ((anchor: unknown, rawProps: Record<string, unknown> = {}) => {
				const mergedProps = new Proxy(rawProps, {
					get(target, key, receiver) {
						if (key === 'engine') return engineId;
						if (key === 'proxyClass') return prop;
						return Reflect.get(target, key, receiver);
					},
					has(target, key) {
						return key === 'engine' || key === 'proxyClass' || Reflect.has(target, key);
					},
					ownKeys(target) {
						return Array.from(new Set([...Reflect.ownKeys(target), 'engine', 'proxyClass']));
					},
					getOwnPropertyDescriptor(target, key) {
						if (key === 'engine' || key === 'proxyClass') {
							return {
								configurable: true,
								enumerable: true,
								value: key === 'engine' ? engineId : prop
							};
						}
						return Reflect.getOwnPropertyDescriptor(target, key);
					}
				});

				return (ProxyNode as unknown as (a: unknown, p: Record<string, unknown>) => unknown)(
					anchor,
					mergedProps
				);
			}) as unknown as Component<DynamicProxyElementProps>;

			cache.set(prop, component);
			return component;
		}
	});
}
