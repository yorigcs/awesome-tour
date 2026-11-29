import {
  type RouterAdapter,
  type UseRouterAdapterOptions,
  useRouterAdapter,
} from '@awesome-tour/react';
import { useNavigate, useRouterState } from '@tanstack/react-router';

/** Router adapter for TanStack Router. Pass the result to `<TourProvider router={…}>`. */
export function useTanStackRouterAdapter(
  options: Pick<UseRouterAdapterOptions, 'match' | 'timeout'> = {},
): RouterAdapter {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  return useRouterAdapter({
    pathname,
    navigate: (path) => navigate({ to: path } as Parameters<typeof navigate>[0]),
    ...options,
  });
}

/** What `createTanStackRouterAdapter` needs from a TanStack router instance. */
export interface TanStackRouterLike {
  state: { location: { pathname: string } };
  navigate(options: { to: string }): unknown;
  subscribe(event: 'onResolved', listener: () => void): () => void;
}

/**
 * Router adapter from the router instance itself, for tours created outside React (a module that
 * calls `createTour`, a store). Inside components, `useTanStackRouterAdapter` does the same.
 */
export function createTanStackRouterAdapter(
  router: TanStackRouterLike,
  options: Pick<RouterAdapter, 'match'> = {},
): RouterAdapter {
  return {
    ...(options.match ? { match: options.match } : {}),
    getPath: () => router.state.location.pathname,
    navigate: async (path) => {
      await router.navigate({ to: path });
    },
    subscribe: (listener) => router.subscribe('onResolved', listener),
  };
}
