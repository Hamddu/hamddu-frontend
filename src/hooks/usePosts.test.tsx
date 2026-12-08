import { defaultScheduler, notifyManager } from "@tanstack/query-core";
import { renderHook, act } from "@testing-library/react-native";
import { postsApi, type LikeResult } from "../services/api";
import type { Post } from "../store/postStore";
import { postKeys, useToggleLike } from "./usePosts";
import {
  axiosError,
  createDeferred,
  createPost,
  createQueryClient,
  createWrapper,
  flushMutation,
  readListPosts,
  seedLists,
} from "./usePosts.testHelpers";

jest.mock("../services/api", () => ({
  postsApi: {
    getPosts: jest.fn(),
    getPostById: jest.fn(),
    addPost: jest.fn(),
    updatePost: jest.fn(),
    deletePost: jest.fn(),
    likePost: jest.fn(),
    unlikePost: jest.fn(),
  },
}));

const mockedLikePost = jest.mocked(postsApi.likePost);
const mockedUnlikePost = jest.mocked(postsApi.unlikePost);

describe("useToggleLike", () => {
  beforeAll(() => {
    notifyManager.setScheduler((callback) => callback());
  });

  afterAll(() => {
    notifyManager.setScheduler(defaultScheduler);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("replaces list and detail like counts with the successful like response", async () => {
    // Given the same post is cached in a list and its detail query
    const queryClient = createQueryClient();
    const post = createPost("like-success");
    const response: LikeResult = { likeCount: 9, isLiked: true };
    const request = createDeferred<LikeResult>();
    mockedLikePost.mockReturnValueOnce(request.promise);
    seedLists(queryClient, [post]);
    queryClient.setQueryData(postKeys.detail(post.id), post);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When the user likes the post and the server confirms its authoritative count
    act(() => result.current.toggle(post));
    await flushMutation();
    await act(async () => {
      request.resolve(response);
      await Promise.resolve();
    });
    await flushMutation();

    // Then both cache surfaces contain the server count and liked state
    expect(readListPosts(queryClient).map(([item]) => item?.likeCount)).toEqual([9, 9]);
    expect(readListPosts(queryClient).map(([item]) => item?.likedByMe)).toEqual([true, true]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(post.id))).toMatchObject({
      likeCount: 9,
      likedByMe: true,
    });
  });

  test("replaces list and detail like counts with the successful unlike response", async () => {
    // Given the same liked post is cached in a list and its detail query
    const queryClient = createQueryClient();
    const post = createPost("unlike-success", { likeCount: 4, likedByMe: true });
    const response: LikeResult = { likeCount: 2, isLiked: false };
    const request = createDeferred<LikeResult>();
    mockedUnlikePost.mockReturnValueOnce(request.promise);
    seedLists(queryClient, [post]);
    queryClient.setQueryData(postKeys.detail(post.id), post);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When the user removes the like and the server confirms its authoritative count
    act(() => result.current.toggle(post));
    await flushMutation();
    await act(async () => {
      request.resolve(response);
      await Promise.resolve();
    });
    await flushMutation();

    // Then both cache surfaces contain the server count and unliked state
    expect(readListPosts(queryClient).map(([item]) => item?.likeCount)).toEqual([2, 2]);
    expect(readListPosts(queryClient).map(([item]) => item?.likedByMe)).toEqual([false, false]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(post.id))).toMatchObject({
      likeCount: 2,
      likedByMe: false,
    });
  });

  test("ignores a duplicate toggle while the first request for that post is pending", async () => {
    // Given a post whose first like request has not completed
    const queryClient = createQueryClient();
    const post = createPost("duplicate");
    const request = createDeferred<LikeResult>();
    mockedLikePost.mockReturnValueOnce(request.promise);
    seedLists(queryClient, [post]);
    queryClient.setQueryData(postKeys.detail(post.id), post);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When two taps arrive synchronously before React renders the optimistic state
    act(() => {
      result.current.toggle(post);
      result.current.toggle(post);
    });
    await flushMutation();

    // Then only one network request is started and the optimistic increment happens once
    expect(mockedLikePost).toHaveBeenCalledTimes(1);
    expect(readListPosts(queryClient).map(([item]) => item?.likeCount)).toEqual([4, 4]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(post.id))).toMatchObject({
      likeCount: 4,
      likedByMe: true,
    });

    await act(async () => {
      request.resolve({ likeCount: 4, isLiked: true });
      await Promise.resolve();
    });
    await flushMutation();
  });

  test("clamps an optimistic unlike count at zero", async () => {
    // Given a liked post whose cached count is already zero
    const queryClient = createQueryClient();
    const post = createPost("zero-unlike", { likeCount: 0, likedByMe: true });
    const request = createDeferred<LikeResult>();
    mockedUnlikePost.mockReturnValueOnce(request.promise);
    seedLists(queryClient, [post]);
    queryClient.setQueryData(postKeys.detail(post.id), post);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When the unlike mutation applies its optimistic update
    act(() => result.current.toggle(post));
    await flushMutation();

    // Then no cache surface reports a negative count
    expect(readListPosts(queryClient).map(([item]) => item?.likeCount)).toEqual([0, 0]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(post.id))).toMatchObject({
      likeCount: 0,
      likedByMe: false,
    });

    await act(async () => {
      request.reject(new Error("network failure"));
      await Promise.resolve();
    });
    await flushMutation();
  });

  test("restores every list and detail cache after an ordinary like failure", async () => {
    // Given different list snapshots and a detail snapshot for the same post
    const queryClient = createQueryClient();
    const listPost = createPost("like-rollback", { likeCount: 3, likedByMe: false });
    const categoryPost = createPost("like-rollback", { likeCount: 7, likedByMe: false });
    const detailPost = createPost("like-rollback", { likeCount: 5, likedByMe: false });
    const request = createDeferred<LikeResult>();
    mockedLikePost.mockReturnValueOnce(request.promise);
    queryClient.setQueryData(postKeys.list("all"), [listPost]);
    queryClient.setQueryData(postKeys.list("crochet"), [categoryPost]);
    queryClient.setQueryData(postKeys.detail(listPost.id), detailPost);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When the like request fails for an ordinary network error
    act(() => result.current.toggle(listPost));
    await flushMutation();
    await act(async () => {
      request.reject(new Error("network failure"));
      await Promise.resolve();
    });
    await flushMutation();

    // Then each cache is exactly restored to its own pre-mutation snapshot
    expect(queryClient.getQueryData<Post[]>(postKeys.list("all"))).toEqual([listPost]);
    expect(queryClient.getQueryData<Post[]>(postKeys.list("crochet"))).toEqual([categoryPost]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(listPost.id))).toEqual(detailPost);
  });

  test("restores every list and detail cache after an ordinary unlike failure", async () => {
    // Given different list snapshots and a detail snapshot for a liked post
    const queryClient = createQueryClient();
    const listPost = createPost("unlike-rollback", { likeCount: 3, likedByMe: true });
    const categoryPost = createPost("unlike-rollback", { likeCount: 7, likedByMe: true });
    const detailPost = createPost("unlike-rollback", { likeCount: 5, likedByMe: true });
    const request = createDeferred<LikeResult>();
    mockedUnlikePost.mockReturnValueOnce(request.promise);
    queryClient.setQueryData(postKeys.list("all"), [listPost]);
    queryClient.setQueryData(postKeys.list("crochet"), [categoryPost]);
    queryClient.setQueryData(postKeys.detail(listPost.id), detailPost);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When the unlike request fails for an ordinary network error
    act(() => result.current.toggle(listPost));
    await flushMutation();
    await act(async () => {
      request.reject(new Error("network failure"));
      await Promise.resolve();
    });
    await flushMutation();

    // Then each cache is exactly restored to its own pre-mutation snapshot
    expect(queryClient.getQueryData<Post[]>(postKeys.list("all"))).toEqual([listPost]);
    expect(queryClient.getQueryData<Post[]>(postKeys.list("crochet"))).toEqual([categoryPost]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(listPost.id))).toEqual(detailPost);
  });

  test("converges a 409 like conflict to liked without changing the prior count", async () => {
    // Given an unliked post with a known count in both cache surfaces
    const queryClient = createQueryClient();
    const post = createPost("like-conflict");
    const request = createDeferred<LikeResult>();
    mockedLikePost.mockReturnValueOnce(request.promise);
    seedLists(queryClient, [post]);
    queryClient.setQueryData(postKeys.detail(post.id), post);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When the server reports that the like already exists
    act(() => result.current.toggle(post));
    await flushMutation();
    await act(async () => {
      request.reject(axiosError(409));
      await Promise.resolve();
    });
    await flushMutation();

    // Then the caches agree that it is liked while retaining the server-known count
    expect(readListPosts(queryClient).map(([item]) => item?.likeCount)).toEqual([3, 3]);
    expect(readListPosts(queryClient).map(([item]) => item?.likedByMe)).toEqual([true, true]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(post.id))).toMatchObject({
      likeCount: 3,
      likedByMe: true,
    });
  });

  test("converges a 404 unlike conflict to unliked without changing the prior count", async () => {
    // Given a liked post with a known count in both cache surfaces
    const queryClient = createQueryClient();
    const post = createPost("unlike-conflict", { likeCount: 3, likedByMe: true });
    const request = createDeferred<LikeResult>();
    mockedUnlikePost.mockReturnValueOnce(request.promise);
    seedLists(queryClient, [post]);
    queryClient.setQueryData(postKeys.detail(post.id), post);
    const { result } = renderHook(() => useToggleLike(), {
      wrapper: createWrapper(queryClient),
    });

    // When the server reports that the like does not exist
    act(() => result.current.toggle(post));
    await flushMutation();
    await act(async () => {
      request.reject(axiosError(404));
      await Promise.resolve();
    });
    await flushMutation();

    // Then the caches agree that it is unliked while retaining the server-known count
    expect(readListPosts(queryClient).map(([item]) => item?.likeCount)).toEqual([3, 3]);
    expect(readListPosts(queryClient).map(([item]) => item?.likedByMe)).toEqual([false, false]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(post.id))).toMatchObject({
      likeCount: 3,
      likedByMe: false,
    });
  });
});
