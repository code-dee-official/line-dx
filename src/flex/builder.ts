import type {
  FlexAction,
  FlexBox,
  FlexBoxLayout,
  FlexBubble,
  FlexBubbleSize,
  FlexBubbleStyles,
  FlexCarousel,
  FlexComponent,
  FlexDirection,
  FlexImage,
  FlexMessage,
  FlexSpacing,
  FlexVideo,
  QuickReply,
} from './types';
import { validateFlexPayload, type FlexValidationOptions, type FlexValidationResult } from './validator';
import { FlexValidationError } from '../errors';

/** Anything that can be turned into a plain object with `.build()`. */
export interface Buildable<T> {
  build(): T;
}

type MaybeBuildable<T> = T | Buildable<T>;

function resolve<T>(value: MaybeBuildable<T>): T {
  return typeof (value as Buildable<T>)?.build === 'function' ? (value as Buildable<T>).build() : (value as T);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** A box section accepts a box, a box builder, or a bare list of components (wrapped in a vertical box). */
export type BoxInput = MaybeBuildable<FlexBox> | Array<MaybeBuildable<FlexComponent>>;

function resolveBox(input: BoxInput): FlexBox {
  if (Array.isArray(input)) return { type: 'box', layout: 'vertical', contents: input.map(resolve) };
  return resolve(input);
}

// ---------------------------------------------------------------------------
// BoxBuilder
// ---------------------------------------------------------------------------

/** Chainable builder for `box` components. */
export class BoxBuilder implements Buildable<FlexBox> {
  private readonly node: FlexBox;

  constructor(layout: FlexBoxLayout = 'vertical') {
    this.node = { type: 'box', layout, contents: [] };
  }

  /** Append one or more components (or builders). */
  add(...components: Array<MaybeBuildable<FlexComponent>>): this {
    this.node.contents.push(...components.map(resolve));
    return this;
  }

  spacing(value: FlexSpacing): this {
    this.node.spacing = value;
    return this;
  }

  margin(value: NonNullable<FlexBox['margin']>): this {
    this.node.margin = value;
    return this;
  }

  padding(value: NonNullable<FlexBox['paddingAll']>): this {
    this.node.paddingAll = value;
    return this;
  }

  background(color: NonNullable<FlexBox['backgroundColor']>): this {
    this.node.backgroundColor = color;
    return this;
  }

  cornerRadius(value: NonNullable<FlexBox['cornerRadius']>): this {
    this.node.cornerRadius = value;
    return this;
  }

  flex(value: number): this {
    this.node.flex = value;
    return this;
  }

  action(action: FlexAction): this {
    this.node.action = action;
    return this;
  }

  /** Set any other box property. */
  set(props: Partial<Omit<FlexBox, 'type' | 'contents'>>): this {
    Object.assign(this.node, props);
    return this;
  }

  build(): FlexBox {
    return clone(this.node);
  }
}

// ---------------------------------------------------------------------------
// BubbleBuilder
// ---------------------------------------------------------------------------

/** Chainable builder for `bubble` containers. */
export class BubbleBuilder implements Buildable<FlexBubble> {
  private readonly node: FlexBubble = { type: 'bubble' };

  size(value: FlexBubbleSize): this {
    this.node.size = value;
    return this;
  }

  direction(value: FlexDirection): this {
    this.node.direction = value;
    return this;
  }

  header(input: BoxInput): this {
    this.node.header = resolveBox(input);
    return this;
  }

  hero(input: MaybeBuildable<FlexBox | FlexImage | FlexVideo>): this {
    this.node.hero = resolve(input);
    return this;
  }

  body(input: BoxInput): this {
    this.node.body = resolveBox(input);
    return this;
  }

  footer(input: BoxInput): this {
    this.node.footer = resolveBox(input);
    return this;
  }

  styles(styles: FlexBubbleStyles): this {
    this.node.styles = { ...this.node.styles, ...styles };
    return this;
  }

  action(action: FlexAction): this {
    this.node.action = action;
    return this;
  }

  build(): FlexBubble {
    return clone(this.node);
  }

  /** Wrap this bubble into a Flex Message. */
  toMessage(altText: string, quickReply?: QuickReply): FlexMessage {
    return new MessageBuilder(altText, this).quickReply(quickReply).build();
  }
}

// ---------------------------------------------------------------------------
// CarouselBuilder
// ---------------------------------------------------------------------------

/** Chainable builder for `carousel` containers. */
export class CarouselBuilder implements Buildable<FlexCarousel> {
  private readonly bubbles: FlexBubble[] = [];

  /** Append one or more bubbles (or bubble builders). */
  add(...bubbles: Array<MaybeBuildable<FlexBubble>>): this {
    this.bubbles.push(...bubbles.map(resolve));
    return this;
  }

  /** Number of bubbles added so far. */
  get length(): number {
    return this.bubbles.length;
  }

  build(): FlexCarousel {
    return { type: 'carousel', contents: clone(this.bubbles) };
  }

  /** Wrap this carousel into a Flex Message. */
  toMessage(altText: string, quickReply?: QuickReply): FlexMessage {
    return new MessageBuilder(altText, this).quickReply(quickReply).build();
  }
}

// ---------------------------------------------------------------------------
// MessageBuilder
// ---------------------------------------------------------------------------

/** Builds a complete Flex Message and can validate it before sending. */
export class MessageBuilder implements Buildable<FlexMessage> {
  private qr: QuickReply | undefined;

  constructor(
    private readonly altTextValue: string,
    private readonly container: MaybeBuildable<FlexBubble | FlexCarousel>,
  ) {}

  quickReply(value: QuickReply | undefined): this {
    this.qr = value;
    return this;
  }

  build(): FlexMessage {
    const message: FlexMessage = { type: 'flex', altText: this.altTextValue, contents: resolve(this.container) };
    if (this.qr) message.quickReply = clone(this.qr);
    return message;
  }

  /** Run the runtime validator against the built message. */
  validate(options?: FlexValidationOptions): FlexValidationResult {
    return validateFlexPayload(this.build(), options);
  }

  /** Build and throw a `FlexValidationError` if the payload is invalid. */
  buildOrThrow(options?: FlexValidationOptions): FlexMessage {
    const message = this.build();
    const result = validateFlexPayload(message, options);
    if (!result.valid) throw new FlexValidationError(result.errors);
    return message;
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Chainable entry point.
 *
 * @example
 * const msg = FlexBuilder.bubble()
 *   .body([text('Hello', { weight: 'bold' })])
 *   .footer(FlexBuilder.box('horizontal').add(button(uriAction('Open', 'https://example.com'))))
 *   .toMessage('Hello');
 */
export const FlexBuilder = {
  bubble: (): BubbleBuilder => new BubbleBuilder(),
  carousel: (): CarouselBuilder => new CarouselBuilder(),
  box: (layout: FlexBoxLayout = 'vertical'): BoxBuilder => new BoxBuilder(layout),
  message: (altText: string, container: MaybeBuildable<FlexBubble | FlexCarousel>): MessageBuilder =>
    new MessageBuilder(altText, container),
} as const;
