import type {
  CameraAction,
  CameraRollAction,
  ClipboardAction,
  DatetimePickerAction,
  FlexBox,
  FlexBoxLayout,
  FlexBubble,
  FlexButton,
  FlexCarousel,
  FlexComponent,
  FlexContainer,
  FlexIcon,
  FlexImage,
  FlexMessage,
  FlexSeparator,
  FlexSpan,
  FlexText,
  FlexVideo,
  LocationAction,
  MessageAction,
  PostbackAction,
  QuickReply,
  TextMessage,
  UriAction,
  FlexAction,
} from './types';

/** Options for a component: every property except the discriminant and required args. */
type Opts<T, K extends keyof T = never> = Omit<T, 'type' | K>;

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** Create a box component. */
export function box(layout: FlexBoxLayout, contents: FlexComponent[] = [], options: Opts<FlexBox, 'layout' | 'contents'> = {}): FlexBox {
  return { type: 'box', layout, contents, ...options };
}

/** Shorthand for `box('vertical', ...)`. */
export function vbox(contents: FlexComponent[] = [], options: Opts<FlexBox, 'layout' | 'contents'> = {}): FlexBox {
  return box('vertical', contents, options);
}

/** Shorthand for `box('horizontal', ...)`. */
export function hbox(contents: FlexComponent[] = [], options: Opts<FlexBox, 'layout' | 'contents'> = {}): FlexBox {
  return box('horizontal', contents, options);
}

/** Shorthand for `box('baseline', ...)`. */
export function baseline(contents: FlexComponent[] = [], options: Opts<FlexBox, 'layout' | 'contents'> = {}): FlexBox {
  return box('baseline', contents, options);
}

/** Create a text component. Pass an array of spans for rich text. */
export function text(value: string | FlexSpan[], options: Opts<FlexText, 'text' | 'contents'> = {}): FlexText {
  if (Array.isArray(value)) return { type: 'text', contents: value, ...options };
  return { type: 'text', text: value, ...options };
}

/** Create a span (only valid inside `text([...spans])`). */
export function span(value: string, options: Opts<FlexSpan, 'text'> = {}): FlexSpan {
  return { type: 'span', text: value, ...options };
}

/** Create a button component. */
export function button(action: FlexAction, options: Opts<FlexButton, 'action'> = {}): FlexButton {
  return { type: 'button', action, ...options };
}

/** Create an image component. `url` must be HTTPS. */
export function image(url: string, options: Opts<FlexImage, 'url'> = {}): FlexImage {
  return { type: 'image', url, ...options };
}

/** Create an icon component (only valid inside baseline boxes). */
export function icon(url: string, options: Opts<FlexIcon, 'url'> = {}): FlexIcon {
  return { type: 'icon', url, ...options };
}

/** Create a separator component. */
export function separator(options: Opts<FlexSeparator> = {}): FlexSeparator {
  return { type: 'separator', ...options };
}

/** Create a video component (only valid as a bubble hero). */
export function video(
  url: string,
  previewUrl: string,
  altContent: FlexBox | FlexImage,
  options: Opts<FlexVideo, 'url' | 'previewUrl' | 'altContent'> = {},
): FlexVideo {
  return { type: 'video', url, previewUrl, altContent, ...options };
}

// ---------------------------------------------------------------------------
// Containers & messages
// ---------------------------------------------------------------------------

/** Create a bubble container. */
export function bubble(options: Opts<FlexBubble> = {}): FlexBubble {
  return { type: 'bubble', ...options };
}

/** Create a carousel container from bubbles (max 12). */
export function carousel(bubbles: FlexBubble[]): FlexCarousel {
  return { type: 'carousel', contents: bubbles };
}

/** Wrap a container into a sendable Flex Message. */
export function flexMessage(altText: string, contents: FlexContainer, quickReply?: QuickReply): FlexMessage {
  const message: FlexMessage = { type: 'flex', altText, contents };
  if (quickReply) message.quickReply = quickReply;
  return message;
}

/** Create a plain text message. */
export function textMessage(value: string): TextMessage {
  return { type: 'text', text: value };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Open a URL (`https://`, `line://`, or `tel:`). */
export function uriAction(label: string | undefined, uri: string, desktopUri?: string): UriAction {
  const action: UriAction = { type: 'uri', uri };
  if (label !== undefined) action.label = label;
  if (desktopUri) action.altUri = { desktop: desktopUri };
  return action;
}

/** Send a text message from the user when tapped. */
export function messageAction(label: string | undefined, messageText: string): MessageAction {
  const action: MessageAction = { type: 'message', text: messageText };
  if (label !== undefined) action.label = label;
  return action;
}

/** Send a postback event to your webhook when tapped. */
export function postbackAction(
  label: string | undefined,
  data: string,
  options: Opts<PostbackAction, 'label' | 'data'> = {},
): PostbackAction {
  const action: PostbackAction = { type: 'postback', data, ...options };
  if (label !== undefined) action.label = label;
  return action;
}

/** Open a date/time picker and post back the selection. */
export function datetimePickerAction(
  label: string | undefined,
  data: string,
  mode: DatetimePickerAction['mode'],
  options: Opts<DatetimePickerAction, 'label' | 'data' | 'mode'> = {},
): DatetimePickerAction {
  const action: DatetimePickerAction = { type: 'datetimepicker', data, mode, ...options };
  if (label !== undefined) action.label = label;
  return action;
}

/** Copy text to the user's clipboard. */
export function clipboardAction(label: string, clipboardText: string): ClipboardAction {
  return { type: 'clipboard', label, clipboardText };
}

/** Open the camera (quick reply only). */
export function cameraAction(label: string): CameraAction {
  return { type: 'camera', label };
}

/** Open the camera roll (quick reply only). */
export function cameraRollAction(label: string): CameraRollAction {
  return { type: 'cameraRoll', label };
}

/** Open the location picker (quick reply only). */
export function locationAction(label: string): LocationAction {
  return { type: 'location', label };
}
