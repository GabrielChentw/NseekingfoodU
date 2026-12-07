import type { Firestore } from "firebase-admin/firestore";
import type { TaskDispatcher } from "./task-dispatcher.js";

export function fixtureTaskDispatcher(db: Firestore): TaskDispatcher {
  return {
    async dispatch({ taskId, runAtMs, payload }) {
      const ref = db.doc("roomTasks/" + taskId);
      return db.runTransaction(async transaction => {
        const current = await transaction.get(ref);
        if (current.exists && current.get("status") !== "pending") return "already_queued";
        transaction.set(ref, { runAtMs, payload, status: "queued" });
        return "queued";
      });
    },
  };
}
