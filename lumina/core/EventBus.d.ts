export type EventListener<TArgs extends any[] = any[]> = (...args: TArgs) => void;
export type UnsubscribeFn = () => void;

export class EventBus {
    on<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    once<TArgs extends any[] = any[]>(event: string, listener: EventListener<TArgs>, context?: unknown): UnsubscribeFn;
    off(event: string, listener?: Function, context?: unknown): boolean;
    emit(event: string, ...args: any[]): boolean;
    hasListeners(event: string): boolean;
    listenerCount(event?: string): number;
    clear(event?: string): void;
}

export default EventBus;

