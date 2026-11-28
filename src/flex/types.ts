/**
 * Strict TypeScript types for LINE Flex Messages.
 *
 * Modeled after the LINE Messaging API reference:
 * https://developers.line.biz/en/reference/messaging-api/#flex-message
 */

// ---------------------------------------------------------------------------
// Primitive value types
// ---------------------------------------------------------------------------

/** Keyword sizes accepted by most size-like properties. */
export type FlexKeywordSize = 'xxs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | '3xl' | '4xl' | '5xl';

/** Pixel value such as `"12px"`. */
export type FlexPixel = `${number}px`;

/** Percentage value such as `"50%"`. */
export type FlexPercent = `${number}%`;

/** Hex color such as `"#06C755"` or `"#06C755CC"`. */
export type FlexColor = `#${string}`;

export type FlexSpacing = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | FlexPixel;
export type FlexMargin = FlexSpacing;
export type FlexOffset = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | FlexPixel | FlexPercent;
export type FlexCornerRadius = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | FlexPixel;
export type FlexBorderWidth = 'none' | 'light' | 'normal' | 'medium' | 'semi-bold' | 'bold' | FlexPixel;
export type FlexGravity = 'top' | 'bottom' | 'center';
export type FlexAlign = 'start' | 'end' | 'center';
export type FlexPosition = 'relative' | 'absolute';
export type FlexJustifyContent = 'flex-start' | 'center' | 'flex-end' | 'space-between' | 'space-around' | 'space-evenly';
export type FlexAlignItems = 'flex-start' | 'center' | 'flex-end';
export type FlexBoxLayout = 'horizontal' | 'vertical' | 'baseline';
export type FlexDirection = 'ltr' | 'rtl';
export type FlexBubbleSize = 'nano' | 'micro' | 'deca' | 'hecto' | 'kilo' | 'mega' | 'giga';
export type FlexImageSize = FlexKeywordSize | 'full' | FlexPixel | FlexPercent;
export type FlexImageAspectRatio = `${number}:${number}`;
export type FlexImageAspectMode = 'cover' | 'fit';
export type FlexTextSize = FlexKeywordSize | FlexPixel;
export type FlexTextWeight = 'regular' | 'bold';
export type FlexTextStyle = 'normal' | 'italic';
export type FlexTextDecoration = 'none' | 'underline' | 'line-through';
export type FlexButtonStyle = 'primary' | 'secondary' | 'link';
export type FlexButtonHeight = 'sm' | 'md';
export type FlexAdjustMode = 'shrink-to-fit';

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export interface PostbackAction {
  type: 'postback';
  label?: string;
  data: string;
  displayText?: string;
  /** @deprecated Use `displayText`. */
  text?: string;
  inputOption?: 'closeRichMenu' | 'openRichMenu' | 'openKeyboard' | 'openVoice';
  fillInText?: string;
}

export interface MessageAction {
  type: 'message';
  label?: string;
  text: string;
}

export interface UriAction {
  type: 'uri';
  label?: string;
  uri: string;
  altUri?: { desktop: string };
}

export interface DatetimePickerAction {
  type: 'datetimepicker';
  label?: string;
  data: string;
  mode: 'date' | 'time' | 'datetime';
  initial?: string;
  max?: string;
  min?: string;
}

export interface CameraAction {
  type: 'camera';
  label: string;
}

export interface CameraRollAction {
  type: 'cameraRoll';
  label: string;
}

export interface LocationAction {
  type: 'location';
  label: string;
}

export interface RichMenuSwitchAction {
  type: 'richmenuswitch';
  label?: string;
  richMenuAliasId: string;
  data: string;
}

export interface ClipboardAction {
  type: 'clipboard';
  label: string;
  clipboardText: string;
}

/** Every action type usable inside a Flex Message. */
export type FlexAction =
  | PostbackAction
  | MessageAction
  | UriAction
  | DatetimePickerAction
  | CameraAction
  | CameraRollAction
  | LocationAction
  | RichMenuSwitchAction
  | ClipboardAction;

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** Properties shared by components that can be placed inside a box. */
export interface FlexComponentBase {
  flex?: number;
  margin?: FlexMargin;
  position?: FlexPosition;
  offsetTop?: FlexOffset;
  offsetBottom?: FlexOffset;
  offsetStart?: FlexOffset;
  offsetEnd?: FlexOffset;
}

export interface FlexBoxLinearGradient {
  type: 'linearGradient';
  angle: `${number}deg`;
  startColor: FlexColor;
  endColor: FlexColor;
  centerColor?: FlexColor;
  centerPosition?: FlexPercent;
}

export interface FlexBox extends FlexComponentBase {
  type: 'box';
  layout: FlexBoxLayout;
  contents: FlexComponent[];
  backgroundColor?: FlexColor;
  borderColor?: FlexColor;
  borderWidth?: FlexBorderWidth;
  cornerRadius?: FlexCornerRadius;
  width?: FlexPixel | FlexPercent;
  maxWidth?: FlexPixel | FlexPercent;
  height?: FlexPixel | FlexPercent;
  maxHeight?: FlexPixel | FlexPercent;
  spacing?: FlexSpacing;
  paddingAll?: FlexSpacing | FlexPercent;
  paddingTop?: FlexSpacing | FlexPercent;
  paddingBottom?: FlexSpacing | FlexPercent;
  paddingStart?: FlexSpacing | FlexPercent;
  paddingEnd?: FlexSpacing | FlexPercent;
  action?: FlexAction;
  justifyContent?: FlexJustifyContent;
  alignItems?: FlexAlignItems;
  background?: FlexBoxLinearGradient;
}

export interface FlexSpan {
  type: 'span';
  text: string;
  size?: FlexTextSize;
  color?: FlexColor;
  weight?: FlexTextWeight;
  style?: FlexTextStyle;
  decoration?: FlexTextDecoration;
}

export interface FlexText extends FlexComponentBase {
  type: 'text';
  text?: string;
  contents?: FlexSpan[];
  size?: FlexTextSize;
  align?: FlexAlign;
  gravity?: FlexGravity;
  wrap?: boolean;
  lineSpacing?: FlexPixel;
  maxLines?: number;
  weight?: FlexTextWeight;
  color?: FlexColor;
  action?: FlexAction;
  style?: FlexTextStyle;
  decoration?: FlexTextDecoration;
  adjustMode?: FlexAdjustMode;
  scaling?: boolean;
}

export interface FlexButton extends FlexComponentBase {
  type: 'button';
  action: FlexAction;
  height?: FlexButtonHeight;
  style?: FlexButtonStyle;
  color?: FlexColor;
  gravity?: FlexGravity;
  adjustMode?: FlexAdjustMode;
  scaling?: boolean;
}

export interface FlexImage extends FlexComponentBase {
  type: 'image';
  url: string;
  align?: FlexAlign;
  gravity?: FlexGravity;
  size?: FlexImageSize;
  aspectRatio?: FlexImageAspectRatio;
  aspectMode?: FlexImageAspectMode;
  backgroundColor?: FlexColor;
  action?: FlexAction;
  animated?: boolean;
}

export interface FlexIcon extends Omit<FlexComponentBase, 'flex'> {
  type: 'icon';
  url: string;
  size?: FlexTextSize;
  aspectRatio?: FlexImageAspectRatio;
  scaling?: boolean;
}

export interface FlexSeparator {
  type: 'separator';
  margin?: FlexMargin;
  color?: FlexColor;
}

export interface FlexFiller {
  /** @deprecated Use `margin`/`spacing`/padding instead. */
  type: 'filler';
  flex?: number;
}

export interface FlexVideo {
  type: 'video';
  url: string;
  previewUrl: string;
  altContent: FlexBox | FlexImage;
  aspectRatio?: FlexImageAspectRatio;
  action?: UriAction;
}

/** Components that may appear inside a box's `contents`. */
export type FlexComponent =
  | FlexBox
  | FlexText
  | FlexButton
  | FlexImage
  | FlexIcon
  | FlexSeparator
  | FlexFiller
  | FlexVideo;

/** Every node type, including spans (which only live inside `FlexText.contents`). */
export type FlexNode = FlexComponent | FlexSpan;

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

export interface FlexBlockStyle {
  backgroundColor?: FlexColor;
  separator?: boolean;
  separatorColor?: FlexColor;
}

export interface FlexBubbleStyles {
  header?: FlexBlockStyle;
  hero?: FlexBlockStyle;
  body?: FlexBlockStyle;
  footer?: FlexBlockStyle;
}

export interface FlexBubble {
  type: 'bubble';
  size?: FlexBubbleSize;
  direction?: FlexDirection;
  header?: FlexBox;
  hero?: FlexBox | FlexImage | FlexVideo;
  body?: FlexBox;
  footer?: FlexBox;
  styles?: FlexBubbleStyles;
  action?: FlexAction;
}

export interface FlexCarousel {
  type: 'carousel';
  contents: FlexBubble[];
}

export type FlexContainer = FlexBubble | FlexCarousel;

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export interface QuickReplyItem {
  type: 'action';
  imageUrl?: string;
  action: FlexAction;
}

export interface QuickReply {
  items: QuickReplyItem[];
}

export interface FlexMessage {
  type: 'flex';
  altText: string;
  contents: FlexContainer;
  quickReply?: QuickReply;
}

export interface TextMessage {
  type: 'text';
  text: string;
  quickReply?: QuickReply;
}

export interface ImageMessage {
  type: 'image';
  originalContentUrl: string;
  previewImageUrl: string;
  quickReply?: QuickReply;
}

export interface StickerMessage {
  type: 'sticker';
  packageId: string;
  stickerId: string;
  quickReply?: QuickReply;
}

/** Messages that LIFF `sendMessages()` / `shareTargetPicker()` understand. */
export type LineMessage = FlexMessage | TextMessage | ImageMessage | StickerMessage;
