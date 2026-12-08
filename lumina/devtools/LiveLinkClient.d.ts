import type * as THREE from 'three';
import type { Engine } from '../core/Engine.js';
import type { GameObject } from '../core/GameObject.js';

export interface LiveLinkOptions {
    url?: string;
    autoConnect?: boolean;
    autoReconnect?: boolean;
    reconnectDelayMs?: number;
    webSocketFactory?: (url: string) => WebSocket;
}

export interface LiveLinkMessage {
    type: string;
    payload?: Record<string, any>;
    timestamp?: number;
}

export interface LiveLinkResult {
    ok: boolean;
    type?: string;
    affected?: number;
    error?: string;
    result?: any;
    name?: string;
}

export class LiveLinkClient {
    engine: Engine;
    url: string;
    autoReconnect: boolean;
    reconnectDelayMs: number;
    stats: {
        messagesReceived: number;
        updatesApplied: number;
        lastUpdateType: string | null;
        lastUpdateTime: number | null;
    };

    constructor(engine: Engine, options?: LiveLinkOptions);

    get isConnected(): boolean;

    bindAsset(assetId: string, gameObject: GameObject): this;
    unbindAsset(assetId: string, gameObject?: GameObject | null): this;
    bindMaterial(materialId: string, material: THREE.Material): this;
    registerHandler(messageType: string, handler: (payload: Record<string, any>, engine: Engine) => any): this;

    connect(url?: string | null): boolean;
    disconnect(): this;
    send(type: string, payload?: Record<string, any>): boolean;
    handleMessage(rawMessage: string | LiveLinkMessage): LiveLinkResult;
    dispose(): void;
}

export default LiveLinkClient;

