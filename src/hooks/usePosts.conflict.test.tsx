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

describe("useToggleLike 409 conflicts", () => {
  beforeAll(() => {
    notifyManager.setScheduler((callback) => callback());
  });

  afterAll(() => {
    notifyManager.setScheduler(defaultScheduler);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("converges a zero-count 409 like conflict to a liked count in list and detail caches", async () => {
    // Given an unliked post whose list and detail caches both report zero likes
    const queryClient = createQueryClient();
    const post = createPost("like-conflict-zero", { likeCount: 0, likedByMe: false });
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

    // Then liked caches expose at least the one like implied by likedByMe=true
    expect(readListPosts(queryClient).map(([item]) => item?.likeCount)).toEqual([1, 1]);
    expect(readListPosts(queryClient).map(([item]) => item?.likedByMe)).toEqual([true, true]);
    expect(queryClient.getQueryData<Post>(postKeys.detail(post.id))).toMatchObject({
      likeCount: 1,
      likedByMe: true,
    });
  });
});
