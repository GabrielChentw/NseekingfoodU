export type RoomTaskPayload = {
  roomId: string;
  attemptId: string;
  kind: "deadline" | "all_responded" | "availability_changed";
  restaurantId?: string;
};
export interface TaskDispatcher {
  dispatch(input: { taskId: string; runAtMs: number; payload: RoomTaskPayload }): Promise<"queued" | "already_queued">;
}
