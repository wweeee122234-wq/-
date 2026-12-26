import type { DirectMessage, MessageThread } from '../types/marketplace';

export type ChatConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

export interface ChatParticipantInfo {
  clientId: string;
  role: 'buyer' | 'seller';
  name: string;
}

export interface ChatSendPayload {
  threadId: string;
  messageId: string;
  listingId: string;
  listingTitleAr: string;
  listingBrand: string;
  listingReference: string;
  listingImageUrl?: string;
  sellerNameAr: string;
  sellerPhone: string;
  buyerName: string;
  buyerPhone?: string;
  senderRole: 'buyer' | 'seller';
  senderName: string;
  senderPhone?: string;
  body: string;
  createdAt: string;
}

export interface ChatSocketCallbacks {
  onStatusChange?: (status: ChatConnectionStatus) => void;
  onInit?: (threads: MessageThread[]) => void;
  onMessage?: (thread: MessageThread, message: DirectMessage) => void;
  onDeleted?: (threadId: string) => void;
  onPresence?: (threadId: string, onlineCount: number, participants: ChatParticipantInfo[]) => void;
  onTyping?: (threadId: string, senderRole: 'buyer' | 'seller', senderName: string, isTyping: boolean) => void;
}

export class ChatSocketClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private manuallyClosed = false;
  private pendingMessages: ChatSendPayload[] = [];
  private activeRoom: { threadId: string; role: 'buyer' | 'seller'; name: string } | null = null;
  private callbacks: ChatSocketCallbacks = {};
  private clientId: string | null = null;

  public setCallbacks(callbacks: ChatSocketCallbacks): void {
    this.callbacks = callbacks;
  }

  public getClientId(): string | null {
    return this.clientId;
  }

  public connect(): void {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manuallyClosed = false;
    this.callbacks.onStatusChange?.(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws/chat`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.callbacks.onStatusChange?.('connected');
        if (this.activeRoom) {
          this.sendFrame({
            type: 'chat:join',
            threadId: this.activeRoom.threadId,
            role: this.activeRoom.role,
            name: this.activeRoom.name,
          });
        }
        this.flushPendingQueue();
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as {
            type?: string;
            clientId?: string;
            threads?: MessageThread[];
            thread?: MessageThread;
            message?: DirectMessage;
            threadId?: string;
            onlineCount?: number;
            participants?: ChatParticipantInfo[];
            senderRole?: 'buyer' | 'seller';
            senderName?: string;
            isTyping?: boolean;
          };

          if (data.type === 'chat:init') {
            if (data.clientId) this.clientId = data.clientId;
            if (Array.isArray(data.threads)) {
              this.callbacks.onInit?.(data.threads);
            }
            return;
          }

          if (data.type === 'chat:message' && data.thread && data.message) {
            this.callbacks.onMessage?.(data.thread, data.message);
            return;
          }

          if (data.type === 'chat:deleted' && data.threadId) {
            this.callbacks.onDeleted?.(data.threadId);
            return;
          }

          if (data.type === 'chat:presence' && data.threadId) {
            this.callbacks.onPresence?.(
              data.threadId,
              Number(data.onlineCount ?? 0),
              Array.isArray(data.participants) ? data.participants : []
            );
            return;
          }

          if (data.type === 'chat:typing' && data.threadId) {
            this.callbacks.onTyping?.(
              data.threadId,
              data.senderRole === 'seller' ? 'seller' : 'buyer',
              data.senderName || '',
              Boolean(data.isTyping)
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.manuallyClosed) {
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // onclose will trigger reconnection cleanly
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.manuallyClosed) return;
    this.callbacks.onStatusChange?.('reconnecting');
    const delayMs = Math.min(8000, 1000 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private sendFrame(frame: Record<string, unknown>): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(frame));
      return true;
    }
    return false;
  }

  private flushPendingQueue(): void {
    if (this.pendingMessages.length === 0) return;
    const copy = [...this.pendingMessages];
    this.pendingMessages = [];
    for (const payload of copy) {
      const sent = this.sendFrame({ type: 'chat:send', payload });
      if (!sent) {
        this.pendingMessages.push(payload);
      }
    }
  }

  public joinRoom(threadId: string, role: 'buyer' | 'seller', name: string): void {
    this.activeRoom = { threadId, role, name };
    this.sendFrame({ type: 'chat:join', threadId, role, name });
  }

  public leaveRoom(): void {
    this.activeRoom = null;
    this.sendFrame({ type: 'chat:leave' });
  }

  public sendTyping(
    threadId: string,
    role: 'buyer' | 'seller',
    name: string,
    isTyping: boolean
  ): void {
    this.sendFrame({ type: 'chat:typing', threadId, role, name, isTyping });
  }

  public sendMessage(payload: ChatSendPayload): void {
    const sent = this.sendFrame({ type: 'chat:send', payload });
    if (!sent) {
      this.pendingMessages.push(payload);
      // Fallback HTTP delivery ensures persistence even before WS reconnect finishes
      fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }
  }

  public deleteThread(threadId: string): void {
    const sent = this.sendFrame({ type: 'chat:delete', threadId });
    if (!sent) {
      fetch(`/api/messages/${encodeURIComponent(threadId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }

  public disconnect(): void {
    this.manuallyClosed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const chatSocket = new ChatSocketClient();
