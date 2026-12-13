# eventing-framework

[![ci](https://github.com/mcking-07/eventing-framework/workflows/publish/badge.svg)](https://github.com/mcking-07/eventing-framework/actions)
[![npm version](https://img.shields.io/npm/v/eventing-framework.svg)](https://www.npmjs.com/package/eventing-framework)
[![license](https://img.shields.io/npm/l/eventing-framework.svg)](https://github.com/mcking-07/eventing-framework/blob/main/LICENSE)
[![aws](https://img.shields.io/badge/aws-SNS%20%7C%20SQS%20%7C%20S3-orange?logo=amazonwebservices&logoColor=white)](https://aws.amazon.com)

an opinionated event-driven framework for building asynchronous systems on amazon web services.

eventing-framework connects services through a typed event bus built on sns topics, sqs queues, and s3 storage. define domain events, run handlers when they arrive, and emit new events from anywhere in your code. the framework handles publishing, polling, oversized payloads, and s3 reference resolution behind the scenes.

- typed domain events with per-service base classes
- transparent oversized payload routing (inline or s3 reference)
- parallel handlers with bounded polling concurrency
- error isolation - a failing handler doesn't block the rest of the batch
- a handler's message is deleted only after the events it emitted are published

eventing-framework lets your services communicate without coupling. publish what happened. subscribe to what matters.

## installation

```sh
npm install eventing-framework
```

requires node.js 20 or later.

## usage

### defining events

extend `DomainEvent` to define your events. use an intermediate base class to inject per-service metadata once.

```typescript
import { DomainEvent } from 'eventing-framework';

class OrderEvent<PayloadType = Record<string, unknown>> extends DomainEvent {
  constructor(name: string, payload: PayloadType) {
    super(name, { ...payload, app: 'order-service', category: 'order' });
  }
}

class OrderPlaced extends OrderEvent<{ id: string; total: number }> {
  constructor(payload: { id: string; total: number }) {
    super('OrderPlaced', payload);
  }
}

class OrderProcessed extends OrderEvent<{ id: string }> {
  constructor(payload: { id: string }) {
    super('OrderProcessed', payload);
  }
}
```

### configuring

configure only what your service needs, topic and storage for the publishing side, queue and storage for the consuming side.

```typescript
import { Application } from 'eventing-framework';

const app = new Application({
  name: 'order-service',
  environment: 'development',
  topic: {
    arn: 'arn:aws:sns:us-east-1:123456789012:order-events',
    config: { region: 'us-east-1' },
  },
  queue: {
    url: 'https://sqs.us-east-1.amazonaws.com/123456789012/notification-queue',
    config: { region: 'us-east-1' },
    params: { MessageAttributeNames: ['All'], WaitTimeSeconds: 5 },
  },
  storage: {
    bucket: 'eventing-reference-bucket',
    config: { region: 'us-east-1' },
  },
  scheduler: { interval: 5_000, concurrency: 1 },
});
```

### consuming events

services consume events published by other services. the framework polls sqs, resolves the payload, and routes it to your handler.

use a typed event map for auto-typed payloads.

```typescript
type AppEvents = {
  OrderPlaced: { id: string; total: number };
  OrderProcessed: { id: string };
};

const app = new Application<AppEvents>({ ... });
app.on('OrderPlaced', async (payload) => {
  console.log(`order ${payload.id} for $${payload.total}`);
});
```

or use an explicit generic on a bare `Application()`.

```typescript
const app = new Application({ ... });
app.on<{ id: string; total: number }>('OrderPlaced', async (payload) => {
  console.log(`order ${payload.id} for $${payload.total}`);
});
```

### publishing events

register the event, then emit from anywhere in your process.

```typescript
import { EventPublisher } from 'eventing-framework';

app.register('OrderProcessed');
EventPublisher.emit(new OrderProcessed({ id: '123' }));
```

### chaining events

a handler can emit the next event in the flow, the chain continues to downstream services without coordination.

```typescript
app.on('OrderPlaced', async (payload) => {
  await processOrder(payload);
  EventPublisher.emit(new OrderProcessed({ id: payload.id }));
});
```

events emitted outside a handler, from webhooks or scheduled jobs, are fire-and-forget. the framework logs a failed publish and does not retry it.

### starting and stopping

```typescript
await app.start();  // begins polling on the configured interval
await app.stop();   // stops polling, waits for in-flight work, clears handlers and registrations
```

`stop()` waits for in-flight polls, their handlers, and the events those handlers emitted. an idle long poll can hold `stop()` for up to `WaitTimeSeconds`. set your shutdown timeout, such as ecs `stopTimeout`, to cover that wait.

don't await `app.stop()` inside a handler. `stop()` waits for that handler to finish, so the call never resolves.

### concurrency

each poll receives up to `MaxNumberOfMessages` messages (10 at most) and runs their handlers in parallel. `scheduler.concurrency` sets how many polls can run at once. it defaults to 1, and invalid values fall back to 1. at most `concurrency × MaxNumberOfMessages` handlers run at the same time. if `concurrency` polls are already running, the scheduler skips that tick.

- handlers in a batch run in parallel, so the framework doesn't keep message order. use standard queues, not fifo queues.
- set the queue's `VisibilityTimeout` longer than your slowest handler plus its publishes. otherwise sqs delivers the message again while a handler is still processing it.
- with long polling (`WaitTimeSeconds: 20`), use a short `interval`. the scheduler still skips ticks while `concurrency` polls are running.

### logging

the framework logs to the console. the default level is `warn`. to change it, set `EVENTING_LOG_LEVEL` to `error`, `warn`, or `debug`. unknown values fall back to `warn`. `error` and `warn` lines go to stderr. `debug` lines go to stdout.

- `error` - failures the framework catches and does not throw to you: failed handlers, failed polls, and failed publishes from outside a handler.
- `warn` - messages and events the framework skips: invalid message bodies, messages with no handler, and events with no publisher.
- `debug` - every step, with message ids, storage keys, client configs, and payloads.

to use your own logger, pass it as `logger` in the application config. any object with `error`, `warn`, and `debug` methods works, including `console`. your logger receives every call, and its own level decides what it writes. `EVENTING_LOG_LEVEL` does not apply to it. each call passes the message, and the data object when there is one. the data object carries the same redactions as the console output. errors arrive as `Error` objects.

at `debug`, the framework logs client configs and event payloads. it redacts `accessKeyId`, `secretAccessKey`, `sessionToken`, `httpAgent`, `httpsAgent`, and `logger` values, and logs everything else as it is. avoid `debug` in production if payloads hold personal data.

## examples

two working examples against localstack, no aws account needed. see [examples](examples/) for more details.

- **[single event](examples/simple/)** - a publisher and a consumer communicating through a single event type
- **[multi-step workflow](examples/advanced/)** - four services chained across three event types, with oversized payloads and error handling

## design decisions

### why sns + sqs + s3

sns handles fan-out to multiple queues. sqs provides at-least-once delivery with visibility timeouts for retry. s3 stores payloads over 240kb. sns allows 256kb per message, and the difference leaves room for the message envelope and attributes. the framework routes oversized payloads transparently, consumers resolve references without knowing the difference.

sns-to-sqs subscriptions must use `RawMessageDelivery: true`. the framework never deletes a message with no registered handler. add a filter policy on the `EventName` message attribute, so each queue receives only the events its service handles.

the framework does not delete s3 objects after consumption. configure an s3 lifecycle policy on your reference bucket to expire objects after a retention period.

### why EventPublisher is static

events come from handlers, webhooks, scheduled jobs - anywhere. a static emitter avoids threading an `Application` reference through every layer of your code. `EventPublisher.emit()` fires locally, `register()` catches it and publishes to sns.

every `Application` in a process shares the emitter, and `stop()` resets it. run one `Application` per process.

### why register() and on() are separate

`register()` controls what leaves the service. `on()` controls what enters. the boundary is explicit; consume without publishing, publish without consuming, or both.

errors in handlers are isolated, one failing handler doesn't block the rest of the batch. the failed message stays in sqs for retry.

## api reference

### Application

```typescript
class Application<Events extends Record<string, unknown>> {
  constructor(config: ApplicationConfig)
  register(event: string): void
  on<PayloadType>(event: string, handler: (payload: PayloadType) => void | Promise<void>): void
  on<Event extends keyof Events>(event: Event, handler: (payload: Events[Event]) => void | Promise<void>): void
  start(): Promise<void>
  stop(): Promise<void>
}
```

### ApplicationConfig

```typescript
type ApplicationConfig = {
  name: string
  environment: 'development' | 'staging' | 'production'

  topic?: {
    arn: string
    config: SNSClientConfig
    params?: Omit<PublishCommandInput, 'TopicArn' | 'Message'>
  }

  queue?: {
    url: string
    config: SQSClientConfig
    params?: Omit<ReceiveMessageCommandInput, 'QueueUrl'>
  }

  storage?: {
    bucket: string
    config: S3ClientConfig
  }

  scheduler?: {
    interval: number
    concurrency?: number
  }

  logger?: {
    error: (message: string, meta?: unknown) => void
    warn: (message: string, meta?: unknown) => void
    debug: (message: string, meta?: unknown) => void
  }
}
```

all service configs are optional, configure only what your service needs.

### DomainEvent

```typescript
class DomainEvent<PayloadType> {
  readonly id: string        // uuid v7
  readonly name: string      // event name
  readonly payload: PayloadType
  readonly timestamp: number // epoch ms
}
```

extend `DomainEvent` to define your events. use an intermediate base class to inject per-service metadata (`app`, `category`) once.

### EventPublisher

```typescript
class EventPublisher {
  static emit<EventType extends DomainEvent>(event: EventType): void
}
```

emits a domain event to local listeners registered via `Application.register()`. can be called from anywhere in your process.
