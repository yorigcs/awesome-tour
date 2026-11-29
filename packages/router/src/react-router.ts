import {
  type RouterAdapter,
  type UseRouterAdapterOptions,
  useRouterAdapter,
} from '@awesome-tour/react';
import { useLocation, useNavigate } from 'react-router';

/**
 * Router adapter for React Router (v6.4+ / v7+). Call it inside your router and pass the result to
 * `<TourProvider router={…}>`.
 */
export function useReactRouterAdapter(
  options: Pick<UseRouterAdapterOptions, 'match' | 'timeout'> = {},
): RouterAdapter {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return useRouterAdapter({ pathname, navigate: (path) => navigate(path), ...options });
}

/** What `createReactRouterAdapter` needs from a data router (`createBrowserRouter`). */
export interface DataRouterLike {
  state: { location: { pathname: string } };
  navigate(to: string): unknown;
  subscribe(listener: () => void): () => void;
}

/**
 * Router adapter from a data router instance, for tours created outside React. Inside components,
 * `useReactRouterAdapter` does the same.
 */
export function createReactRouterAdapter(
  router: DataRouterLike,
  options: Pick<RouterAdapter, 'match'> = {},
): RouterAdapter {
  return {
    ...(options.match ? { match: options.match } : {}),
    getPath: () => router.state.location.pathname,
    navigate: async (path) => {
      await router.navigate(path);
    },
    subscribe: (listener) => router.subscribe(listener),
  };
}
