import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react-native";
import type { ReactNode } from "react";
import type { Post } from "../store/postStore";
import { postKeys } from "./usePosts";

export type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

export function createDeferred<T>(): Deferred<T> {
  let resolvePromise: (value: T | PromiseLike<T>) => void = () => undefined;
  let rejectPromise: (reason?: unknown) => void = () => undefined;
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  return { promise, resolve: resolvePromise, reject: rejectPromise };
}

export function createPost(id: string, overrides: Partial<Post> = {}): Post {
  return {
    id,
    title: `post-${id}`,
    body: "body",
    author: { id: "author-1", nickname: "뜨개인" },
    category: null,
    likeCount: 3,
    commentCount: 0,
    likedByMe: false,
    createdAt: "2026-09-11T00:00:00.000Z",
    ...overrides,
  };
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
}

export function createWrapper(queryClient: QueryClient) {
  return function QueryProvider({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

export async function flushMutation(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

export function seedLists(queryClient: QueryClient, posts: Post[]): void {
  queryClient.setQueryData(postKeys.list("all"), posts);
  queryClient.setQueryData(postKeys.list("crochet"), posts);
}

export function readListPosts(queryClient: QueryClient): Post[][] {
  return [
    queryClient.getQueryData<Post[]>(postKeys.list("all")) ?? [],
    queryClient.getQueryData<Post[]>(postKeys.list("crochet")) ?? [],
  ];
}

export function axiosError(status: number): unknown {
  return { isAxiosError: true, response: { status } };
}
