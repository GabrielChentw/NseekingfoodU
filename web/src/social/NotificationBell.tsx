import { useEffect, useRef, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import type { Invite } from "../../../functions/src/contracts";
import { db } from "../lib/firebase";
import { errorMessage, invoke } from "../lib/api";
import "./NotificationBell.css";

type InboxItem = Invite & { id: string };

type NotificationBellProps = {
  uid: string;
  activeRoomId?: string;
  openRoom: (roomId: string) => void;
};

const TOAST_DURATION_MS = 7000;
const MAX_TOASTS = 3;

function formatTime(ms: number) {
  return new Date(ms).toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function getInitial(name: string) {
  return (name.trim().charAt(0) || "?").toUpperCase();
}

function dismissedStorageKey(uid: string) {
  return `nseekingfoodu:dismissed-invites:${uid}`;
}

function loadDismissedIds(uid: string): string[] {
  try {
    const raw = window.localStorage.getItem(dismissedStorageKey(uid));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function saveDismissedIds(uid: string, ids: string[]) {
  try {
    window.localStorage.setItem(dismissedStorageKey(uid), JSON.stringify(ids.slice(-200)));
  } catch {
    // 略過無痕模式或瀏覽器儲存空間限制
  }
}

export function NotificationBell({ uid, activeRoomId, openRoom }: NotificationBellProps) {
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => loadDismissedIds(uid));
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<InboxItem[]>([]);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const rootRef = useRef<HTMLDivElement | null>(null);
  const initializedRef = useRef(false);
  const seenIdsRef = useRef(new Set<string>());
  const dismissedRef = useRef(new Set<string>(loadDismissedIds(uid)));
  const timersRef = useRef(new Map<string, number>());
  const activeRoomIdRef = useRef(activeRoomId);
  activeRoomIdRef.current = activeRoomId;

  const baseTitleRef = useRef<string>(
    typeof document !== "undefined"
      ? document.title.replace(/^\(\d+\)\s*/, "") || "央大美食地圖"
      : "央大美食地圖",
  );

  function dismissToast(id: string) {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(item => item.id !== id));
  }

  function dismissInvite(id: string) {
    dismissToast(id);
    dismissedRef.current.add(id);
    setDismissedIds(prev => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveDismissedIds(uid, next);
      return next;
    });
  }

  function clearAllTimers() {
    for (const timer of timersRef.current.values()) {
      window.clearTimeout(timer);
    }
    timersRef.current.clear();
  }

  // 即時監聽 Firestore users/{uid}/inbox
  useEffect(() => {
    const initialDismissed = loadDismissedIds(uid);
    dismissedRef.current = new Set(initialDismissed);
    setDismissedIds(initialDismissed);

    initializedRef.current = false;
    seenIdsRef.current = new Set();
    clearAllTimers();
    setToasts([]);
    setOpen(false);
    setNotice("");
    setError("");

    const stop = onSnapshot(
      collection(db, "users", uid, "inbox"),
      snapshot => {
        const pending = snapshot.docs
          .map(item => ({ id: item.id, ...(item.data() as Invite) }))
          .filter(invite => invite.status === "pending")
          .sort((a, b) => b.createdAtMs - a.createdAtMs);

        setInbox(pending);

        const pendingIds = new Set(pending.map(item => item.id));

        if (!initializedRef.current) {
          for (const id of pendingIds) seenIdsRef.current.add(id);
          initializedRef.current = true;
          return;
        }

        setToasts(prev => prev.filter(item => pendingIds.has(item.id)));

        const newcomers = pending.filter(item => {
          if (seenIdsRef.current.has(item.id) || dismissedRef.current.has(item.id)) return false;
          seenIdsRef.current.add(item.id);
          if (item.kind === "room" && item.roomId && item.roomId === activeRoomIdRef.current) {
            return false;
          }
          return true;
        });

        if (newcomers.length > 0) {
          setToasts(prev => [...newcomers, ...prev].slice(0, MAX_TOASTS));
          for (const item of newcomers) {
            const existing = timersRef.current.get(item.id);
            if (existing !== undefined) window.clearTimeout(existing);
            const timer = window.setTimeout(() => dismissToast(item.id), TOAST_DURATION_MS);
            timersRef.current.set(item.id, timer);
          }
        }
      },
      cause => setError(errorMessage(cause)),
    );

    return () => {
      stop();
      clearAllTimers();
    };
  }, [uid]);

  const visibleInbox = inbox.filter(item => !dismissedIds.includes(item.id));
  const unreadCount = visibleInbox.length;

  // 同步更新瀏覽器分頁標題未讀數
  useEffect(() => {
    const baseTitle = baseTitleRef.current;
    document.title = unreadCount > 0 ? `(${unreadCount}) ${baseTitle}` : baseTitle;
    return () => {
      document.title = baseTitle;
    };
  }, [unreadCount]);

  // 點擊外部或按 Escape 自動收合下拉清單
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleInvite(invite: InboxItem, fromToast = false) {
    setBusyId(invite.id);
    setError("");
    setNotice("");
    try {
      if (invite.kind === "friend") {
        await invoke("acceptFriend", { inviteId: invite.id });
        dismissToast(invite.id);
      } else {
        const { roomId } = await invoke<{ roomId: string }>("joinRoom", { inviteId: invite.id });
        dismissToast(invite.id);
        setOpen(false);
        openRoom(roomId);
      }
    } catch (cause) {
      const message = errorMessage(cause);
      if (invite.kind === "room" && (message.includes("這輪已開始") || message.includes("找不到"))) {
        dismissInvite(invite.id);
        setNotice("這輪已開始或已結束，已幫你自動清除過期邀請。");
      } else {
        setError(message);
      }
      if (fromToast) {
        dismissToast(invite.id);
        setOpen(true);
      }
    } finally {
      setBusyId("");
    }
  }

  return (
    <>
      <div className="nb-root" ref={rootRef}>
        <button
          type="button"
          className={`nb-trigger${unreadCount > 0 ? " nb-has-unread" : ""}`}
          aria-label={unreadCount > 0 ? `通知，${unreadCount} 則未處理邀請` : "通知"}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => {
            setError("");
            setNotice("");
            setOpen(prev => !prev);
          }}
        >
          <svg
            className="nb-bell-icon"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {unreadCount > 0 && (
            <span className="nb-badge" aria-hidden="true">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="nb-dropdown" role="dialog" aria-label="站內通知清單">
            <div className="nb-dropdown-head">
              <div className="nb-head-title">
                <span className="nb-head-dot" aria-hidden="true" />
                <strong>通知中心</strong>
              </div>
              <span className={`nb-count-pill${unreadCount === 0 ? " is-clear" : ""}`}>
                {unreadCount > 0 ? `${unreadCount} 則待處理` : "無未讀"}
              </span>
            </div>

            <div className="nb-dropdown-body">
              {notice && (
                <div className="nb-banner nb-banner-info" role="status">
                  <svg className="nb-banner-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 16v-4" />
                    <path d="M12 8h.01" />
                  </svg>
                  <span className="nb-banner-text">{notice}</span>
                  <button
                    type="button"
                    className="nb-banner-close"
                    aria-label="關閉訊息"
                    onClick={() => setNotice("")}
                  >
                    ×
                  </button>
                </div>
              )}

              {error && (
                <div className="nb-banner nb-banner-error" role="alert">
                  <svg className="nb-banner-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 8v4" />
                    <path d="M12 16h.01" />
                  </svg>
                  <span className="nb-banner-text">{error}</span>
                  <button
                    type="button"
                    className="nb-banner-close"
                    aria-label="關閉錯誤"
                    onClick={() => setError("")}
                  >
                    ×
                  </button>
                </div>
              )}

              {unreadCount === 0 ? (
                <div className="nb-empty-card">
                  <div className="nb-empty-icon" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                      <polyline points="22 4 12 14.01 9 11.01" />
                    </svg>
                  </div>
                  <p className="nb-empty-title">目前沒有新通知</p>
                  <p className="nb-empty-sub">有好友申請或揪團邀請時，會即時出現在這裡。</p>
                </div>
              ) : (
                <ul className="nb-list">
                  {visibleInbox.map(invite => (
                    <li key={invite.id} className="nb-item">
                      <div className={`nb-avatar nb-avatar-${invite.kind}`} aria-hidden="true">
                        {getInitial(invite.sender.displayName)}
                      </div>
                      <div className="nb-item-body">
                        <div className="nb-item-meta">
                          <span className={`nb-kind nb-kind-${invite.kind}`}>
                            {invite.kind === "friend" ? "好友" : "揪團"}
                          </span>
                          <span className="nb-time">{formatTime(invite.createdAtMs)}</span>
                        </div>
                        <div className="nb-item-text">
                          <strong>{invite.sender.displayName}</strong>
                          <small>
                            {invite.kind === "friend" ? "想加你為好友" : "邀你一起選餐"}
                          </small>
                        </div>
                      </div>
                      <div className="nb-item-actions">
                        <button
                          type="button"
                          className={`nb-action nb-action-${invite.kind}`}
                          disabled={!!busyId}
                          onClick={() => void handleInvite(invite)}
                        >
                          {busyId === invite.id
                            ? "處理中…"
                            : invite.kind === "friend"
                              ? "接受好友"
                              : "加入房間"}
                        </button>
                        <button
                          type="button"
                          className="nb-dismiss"
                          aria-label="移除這則通知"
                          title="移除通知"
                          disabled={!!busyId}
                          onClick={() => dismissInvite(invite.id)}
                        >
                          ×
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      {toasts.length > 0 && (
        <div className="nb-toast-stack" aria-live="polite" aria-label="即時邀請提醒">
          {toasts.map(invite => (
            <div key={invite.id} className="nb-toast">
              <div className="nb-toast-head">
                <span className={`nb-kind nb-kind-${invite.kind}`}>
                  {invite.kind === "friend" ? "新好友申請" : "新揪團邀請"}
                </span>
                <button
                  type="button"
                  className="nb-toast-close"
                  aria-label="關閉提示"
                  onClick={() => dismissToast(invite.id)}
                >
                  ×
                </button>
              </div>
              <div className="nb-toast-body">
                <div className={`nb-avatar nb-avatar-${invite.kind}`} aria-hidden="true">
                  {getInitial(invite.sender.displayName)}
                </div>
                <p className="nb-toast-message">
                  <strong>{invite.sender.displayName}</strong>{" "}
                  {invite.kind === "friend" ? "想加你為好友" : "邀你一起選餐！"}
                </p>
              </div>
              <div className="nb-toast-actions">
                <button
                  type="button"
                  className={`nb-action nb-action-${invite.kind}`}
                  disabled={!!busyId}
                  onClick={() => void handleInvite(invite, true)}
                >
                  {busyId === invite.id
                    ? "處理中…"
                    : invite.kind === "friend"
                      ? "立即接受"
                      : "立即入房"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}