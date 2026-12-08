import { useRef } from "react";
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import axios from "axios";
import { postsApi } from '../services/api';
import { Post } from '../store/postStore';

export const postKeys = {
  all: ['posts'] as const,
  lists: () => [...postKeys.all, 'list'] as const,
  list: (categoryId?: string) => [...postKeys.lists(), { categoryId }] as const,
  detail: (id: string) => [...postKeys.all, id] as const,
};

export const usePosts = (categoryId?: string) => {
  return useQuery({
    queryKey: postKeys.list(categoryId),
    queryFn: () => postsApi.getPosts(categoryId),
    placeholderData: (previousData) => previousData,
  });
};

export const usePost = (postId: string) => {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: postKeys.detail(postId),
    queryFn: () => postsApi.getPostById(postId),
    enabled: !!postId,
    initialData: () =>
      queryClient
        .getQueriesData<Post[]>({ queryKey: postKeys.lists() })
        .flatMap(([, posts]) => posts ?? [])
        .find((post) => post.id === postId),
    initialDataUpdatedAt: 0,
  });
};

export const useAddPost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: postsApi.addPost,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: postKeys.lists() });
    },
  });
};

export const useUpdatePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: postsApi.updatePost,
    onSuccess: (post) => {
      queryClient.setQueryData(postKeys.detail(post.id), post);
      queryClient.invalidateQueries({ queryKey: postKeys.lists() });
    },
  });
};

export const useDeletePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: postsApi.deletePost,
    onSuccess: (_, postId) => {
      queryClient.removeQueries({ queryKey: postKeys.detail(postId) });
      queryClient.invalidateQueries({ queryKey: postKeys.lists() });
    },
  });
};

type LikeMutationContext = {
  readonly previousLists: Array<[readonly unknown[], Post[] | undefined]>;
  readonly previousDetail: Post | undefined;
};

function restorePreviousLikeCaches(
  queryClient: QueryClient,
  postId: string,
  context: LikeMutationContext | undefined,
): void {
  if (!context) return;
  for (const [key, data] of context.previousLists) {
    queryClient.setQueryData(key, data);
  }
  if (context.previousDetail) {
    queryClient.setQueryData(postKeys.detail(postId), context.previousDetail);
  }
}

export const useLikePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: postsApi.likePost,
    onMutate: async (postId: string) => {
      await queryClient.cancelQueries({ queryKey: postKeys.all });
      const previousLists = queryClient.getQueriesData<Post[]>({ queryKey: postKeys.lists() });
      const previousDetail = queryClient.getQueryData<Post>(postKeys.detail(postId));
      queryClient.setQueriesData<Post[]>({ queryKey: postKeys.lists() }, (old) =>
        old?.map((p) =>
          p.id === postId ? { ...p, likeCount: p.likeCount + 1, likedByMe: true } : p
        )
      );
      queryClient.setQueryData<Post>(postKeys.detail(postId), (old) =>
        old ? { ...old, likeCount: old.likeCount + 1, likedByMe: true } : old
      );
      return { previousLists, previousDetail };
    },
    onError: (err, postId, context) => {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        restorePreviousLikeCaches(queryClient, postId, context);
        queryClient.setQueryData<Post>(postKeys.detail(postId), (old) =>
          old ? { ...old, likeCount: Math.max(1, old.likeCount), likedByMe: true } : old
        );
        queryClient.setQueriesData<Post[]>({ queryKey: postKeys.lists() }, (old) =>
          old?.map((p) =>
            p.id === postId ? { ...p, likeCount: Math.max(1, p.likeCount), likedByMe: true } : p
          )
        );
        return;
      }
      restorePreviousLikeCaches(queryClient, postId, context);
    },
    onSuccess: (data, postId) => {
      queryClient.setQueryData<Post>(postKeys.detail(postId), (old) =>
        old ? { ...old, likeCount: data.likeCount ?? old.likeCount, likedByMe: true } : old
      );
      queryClient.setQueriesData<Post[]>({ queryKey: postKeys.lists() }, (old) =>
        old?.map((p) =>
          p.id === postId
            ? { ...p, likeCount: data.likeCount ?? p.likeCount, likedByMe: true }
            : p
        )
      );
    },
  });
};

export const useUnlikePost = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: postsApi.unlikePost,
    onMutate: async (postId: string) => {
      await queryClient.cancelQueries({ queryKey: postKeys.all });
      const previousLists = queryClient.getQueriesData<Post[]>({ queryKey: postKeys.lists() });
      const previousDetail = queryClient.getQueryData<Post>(postKeys.detail(postId));
      queryClient.setQueriesData<Post[]>({ queryKey: postKeys.lists() }, (old) =>
        old?.map((p) =>
          p.id === postId
            ? { ...p, likeCount: Math.max(0, p.likeCount - 1), likedByMe: false }
            : p
        )
      );
      queryClient.setQueryData<Post>(postKeys.detail(postId), (old) =>
        old ? { ...old, likeCount: Math.max(0, old.likeCount - 1), likedByMe: false } : old
      );
      return { previousLists, previousDetail };
    },
    onError: (err, postId, context) => {
      if (axios.isAxiosError(err) && err.response?.status === 404) {
        restorePreviousLikeCaches(queryClient, postId, context);
        queryClient.setQueryData<Post>(postKeys.detail(postId), (old) =>
          old ? { ...old, likedByMe: false } : old
        );
        queryClient.setQueriesData<Post[]>({ queryKey: postKeys.lists() }, (old) =>
          old?.map((p) =>
            p.id === postId ? { ...p, likedByMe: false } : p
          )
        );
        return;
      }
      restorePreviousLikeCaches(queryClient, postId, context);
    },
    onSuccess: (data, postId) => {
      queryClient.setQueryData<Post>(postKeys.detail(postId), (old) =>
        old ? { ...old, likeCount: data.likeCount ?? old.likeCount, likedByMe: false } : old
      );
      queryClient.setQueriesData<Post[]>({ queryKey: postKeys.lists() }, (old) =>
        old?.map((p) =>
          p.id === postId
            ? { ...p, likeCount: data.likeCount ?? p.likeCount, likedByMe: false }
            : p
        )
      );
    },
  });
};

export const useToggleLike = () => {
  const likeMutation = useLikePost();
  const unlikeMutation = useUnlikePost();
  const pendingPostIds = useRef(new Set<string>());
  const toggle = (post: Post) => {
    if (pendingPostIds.current.has(post.id)) return;
    pendingPostIds.current.add(post.id);
    const mutation = post.likedByMe ? unlikeMutation : likeMutation;
    const release = () => pendingPostIds.current.delete(post.id);
    mutation.mutateAsync(post.id).then(release, release);
  };
  return { toggle, isPending: likeMutation.isPending || unlikeMutation.isPending };
};
