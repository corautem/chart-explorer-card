import { css } from 'lit';

export const cardStyles = css`
  /* The editor's pick button is on: a click names a part of the card. */
  :host([picking]) ha-card {
    outline: 2px dashed var(--primary-color);
    outline-offset: -2px;
  }
  :host([picking]) * {
    cursor: crosshair !important;
  }
  /* A disabled button swallows the click; let it fall to the toolbar. */
  :host([picking]) button:disabled {
    pointer-events: none;
  }
  :host {
    display: block;
    /* A chosen chip or row in the Presets menu, and Apply: a primary tint, text in the text colour. */
    --cec-track: rgba(var(--rgb-primary-text-color, 33, 33, 33), 0.05);
    --cec-hover: rgba(var(--rgb-primary-text-color, 33, 33, 33), 0.07);
    --cec-tint: rgba(var(--rgb-primary-color, 3, 169, 244), 0.2);
    --cec-ring: rgba(var(--rgb-primary-color, 3, 169, 244), 0.6);
    --cec-surface: var(--card-background-color, #fff);
    --cec-shadow: 0 1px 2px rgba(0, 0, 0, 0.08), 0 8px 24px rgba(0, 0, 0, 0.16);
    --cec-fast: var(--ha-animation-duration-fast, 150ms);
    /* corner_radius; the card sets it on the host. */
    --cec-radius: 20px;
  }
  ha-card {
    display: flex;
    flex-direction: column;
    height: 100%;
    box-sizing: border-box;
    padding: 10px 12px 8px;
    overflow: visible;
  }
  /* Home Assistant sets --rgb-primary-text-color and --rgb-primary-color only when a theme gives the colour
     in hex, so the rgba() lines above can leave a dark card with dark tracks. Where color-mix() exists, mix
     from the colours themselves. A custom property takes any value, so an engine without color-mix() would
     not fall back to an earlier line: the dark surface sits inside this block too. */
  @supports (color: color-mix(in srgb, red, blue)) {
    :host {
      --cec-track: color-mix(in srgb, var(--primary-text-color, #212121) 5%, transparent);
      --cec-hover: color-mix(in srgb, var(--primary-text-color, #212121) 7%, transparent);
      --cec-tint: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent);
      --cec-ring: color-mix(in srgb, var(--primary-color, #03a9f4) 60%, transparent);
    }
    /* In a dark theme a raised surface is a step lighter than the card, so menus stand off it. */
    ha-card.dark {
      --cec-surface: color-mix(in srgb, var(--card-background-color, #1c1c1c) 94%, #fff);
    }
  }
  .title {
    font-size: 16px;
    font-weight: 500;
    line-height: 1.3;
    color: var(--primary-text-color);
    padding: 2px 2px 8px;
  }

  /* Toolbar: one capsule, its parts pills on a faint track */
  .toolbar-wrap {
    position: relative;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 2px;
    min-height: 34px;
    padding: 2px;
    box-sizing: border-box;
    border-radius: var(--cec-radius);
    background: var(--cec-track);
    overflow: hidden;
  }
  .bottom .toolbar-wrap {
    padding-top: 6px;
  }
  button {
    font: inherit;
    font-size: 13px;
    color: var(--primary-text-color);
    background: none;
    border: 0;
    border-radius: var(--cec-radius);
    height: 30px;
    padding: 0 10px;
    cursor: pointer;
    white-space: nowrap;
    flex: none;
    transition: background-color var(--cec-fast) ease;
  }
  button:hover {
    background: var(--cec-hover);
  }
  /* 2 px less than the capsule, its padding, so the buttons stay concentric inside it. */
  .toolbar button {
    border-radius: max(0px, calc(var(--cec-radius) - 2px));
  }
  button:focus-visible {
    outline: 2px solid var(--primary-text-color);
    outline-offset: -2px;
  }
  /* Text stays in the text colour: the default primary is 2.6:1 on white. */
  .menu button.active,
  .popover button.active {
    background: var(--cec-tint);
  }
  .toolbar.no-track {
    background: none;
  }
  button:disabled,
  button[aria-disabled='true'] {
    opacity: 0.4;
    cursor: default;
    background: none;
  }
  .icon-button {
    width: 30px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  svg {
    width: 20px;
    height: 20px;
    fill: currentColor;
    flex: none;
  }
  .with-icon {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding-block: 0;
    padding-inline: 12px 6px;
  }
  /* A dot on Now: filled while the window runs up to the present and follows it,
     hollow otherwise, so the button keeps one width. */
  .now {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .now::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px currentColor;
    opacity: 0.45;
  }
  .now.live::before {
    background: var(--success-color, #4caf50);
    box-shadow: none;
    opacity: 1;
  }
  .animate .now.live::before {
    animation: pulse 2.4s ease-out infinite;
  }
  @keyframes pulse {
    0% {
      box-shadow: 0 0 0 0 color-mix(in srgb, var(--success-color, #4caf50) 50%, transparent);
    }
    60%,
    100% {
      box-shadow: 0 0 0 5px transparent;
    }
  }
  .label {
    flex: 1 0 auto;
    text-align: center;
    color: var(--primary-text-color);
    padding: 0 8px;
    font-variant-numeric: tabular-nums;
  }
  /* Narrow cards: tighter parts, so the two date lines keep their full text. */
  .toolbar.stacked {
    gap: 0;
  }
  .stacked button {
    padding: 0 7px;
  }
  .stacked .icon-button {
    width: 28px;
    padding: 0;
  }
  .stacked .with-icon {
    padding: 0 2px 0 8px;
  }
  .stacked .now {
    gap: 4px;
  }
  .stacked .label {
    display: inline-flex;
    flex-direction: column;
    justify-content: center;
    font-size: 12px;
    line-height: 1.2;
    height: 30px;
    padding: 0 4px;
    border-radius: max(0px, calc(var(--cec-radius) - 2px));
  }
  .stacked .label span {
    display: block;
  }
  .shrink .label {
    flex: 1 1 auto;
    min-width: 0;
  }
  .shrink .label span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Narrowest cards: the label takes a row of its own under the buttons. */
  .toolbar.wrap {
    flex-wrap: wrap;
  }
  .wrap .label {
    order: 1;
    flex: 1 0 100%;
  }

  /* Menus and the custom range */
  .menu,
  .popover {
    position: absolute;
    top: calc(100% + 6px);
    inset-inline-end: 0;
    z-index: 8;
    background: var(--cec-surface);
    color: var(--primary-text-color);
    border: 1px solid var(--divider-color);
    border-radius: min(var(--cec-radius), var(--ha-border-radius-lg, 12px));
    box-shadow: var(--cec-shadow);
    padding: 6px;
    min-width: 200px;
    box-sizing: border-box;
  }
  /* The middle list scrolls; quick ranges and Custom stay in view. */
  .menu {
    display: flex;
    flex-direction: column;
  }
  .menu-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    /* A shadow at an edge while entries lie beyond it; the covers scroll with the list and hide it at either end. */
    background:
      linear-gradient(var(--cec-surface) 40%, transparent) top / 100% 20px no-repeat local,
      linear-gradient(transparent, var(--cec-surface) 60%) bottom / 100% 20px no-repeat local,
      linear-gradient(color-mix(in srgb, var(--primary-text-color) 22%, transparent), transparent) top / 100% 8px no-repeat scroll,
      linear-gradient(transparent, color-mix(in srgb, var(--primary-text-color) 22%, transparent)) bottom / 100% 8px no-repeat scroll;
  }
  .menu-top {
    flex: none;
    border-bottom: 1px solid var(--divider-color);
    margin: 0 -6px 6px;
    padding: 0 6px 8px;
  }
  .menu-bottom {
    flex: none;
    border-top: 1px solid var(--divider-color);
    margin: 6px -6px 0;
    padding: 6px 6px 0;
  }
  .popover {
    overflow-y: auto;
  }
  .bottom .menu,
  .bottom .popover {
    top: auto;
    bottom: calc(100% + 6px);
  }
  .animate .menu,
  .animate .popover {
    animation: rise var(--cec-fast) cubic-bezier(0.2, 0, 0, 1);
  }
  .animate.bottom .menu,
  .animate.bottom .popover {
    animation-name: drop;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    justify-content: flex-start;
    border-radius: min(var(--cec-radius), var(--ha-border-radius-md, 8px));
    height: 36px;
    padding: 0 10px;
    font-size: 14px;
  }
  .menu-list svg {
    margin-inline-start: auto;
    width: 18px;
    height: 18px;
  }
  .menu .section {
    font-size: 12px;
    font-weight: 500;
    color: var(--secondary-text-color);
    padding: 4px 10px 6px;
  }
  .menu .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0 4px;
  }
  .menu .chips button {
    width: auto;
    height: 30px;
    padding: 0 12px;
    font-size: 13px;
    border-radius: var(--cec-radius);
    box-shadow: inset 0 0 0 1px var(--divider-color);
  }
  /* The tick carries the state; the tint alone is under 3:1 in light themes. */
  .menu .chips button {
    gap: 4px;
  }
  .menu .chips svg {
    width: 16px;
    height: 16px;
    margin-inline-start: -4px;
  }
  .menu hr {
    border: 0;
    border-top: 1px solid var(--divider-color);
    margin: 6px -6px;
  }
  .popover {
    padding: 12px;
    min-width: 260px;
  }
  .popover label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--secondary-text-color);
    margin-bottom: 10px;
  }
  .popover input {
    font: inherit;
    font-size: 14px;
    color: var(--primary-text-color);
    background: var(--cec-track);
    border: 1px solid var(--divider-color);
    border-radius: min(var(--cec-radius), var(--ha-border-radius-md, 8px));
    height: 36px;
    padding: 0 10px;
    box-sizing: border-box;
    color-scheme: light dark;
    font-variant-numeric: tabular-nums;
  }
  .popover input:focus-visible {
    outline: 2px solid var(--primary-text-color);
    outline-offset: -1px;
  }
  .popover .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 2px;
  }
  .popover .actions button {
    height: 32px;
    padding: 0 16px;
  }
  /* Home Assistant's red reads at 4.29:1 on white and 3.97:1 on #1c1c1c; 15 % of the text colour lifts it to 5.28:1 and 4.62:1. Without color-mix() the text colour is inherited. */
  .popover .error,
  .notice {
    color: color-mix(in srgb, var(--error-color, #db4437) 85%, var(--primary-text-color));
    font-size: 12px;
    margin-bottom: 6px;
  }

  /* Values above the chart */
  .values {
    display: flex;
    flex-wrap: wrap;
    gap: 4px var(--values-gap, 18px);
    padding: 8px 0 4px;
    /* The height held while hovering includes the padding. */
    box-sizing: border-box;
  }
  .align-center {
    justify-content: center;
  }
  .align-right {
    justify-content: flex-end;
  }
  .align-spread {
    justify-content: space-between;
  }
  .align-even {
    justify-content: space-evenly;
  }
  /* Hidden dates keep their space, empty, so nothing else moves into it. */
  .label.placeholder {
    visibility: hidden;
    pointer-events: none;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    white-space: nowrap;
    font-size: 13px;
    height: 30px;
  }
  .stacked .label.placeholder {
    flex-direction: column;
    font-size: 12px;
  }
  .pie-name {
    position: absolute;
    top: 2px;
    transform: translateX(-50%);
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--secondary-text-color);
    font-size: 12px;
    pointer-events: none;
    white-space: nowrap;
  }
  /* The total in the middle of a donut of meters. */
  .pie-total {
    position: absolute;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
    white-space: nowrap;
  }
  .pie-total b {
    font-size: var(--total-size, 20px);
    font-weight: 500;
    line-height: 1.2;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
  }
  .pie-total b small {
    font-size: 0.6em;
    font-weight: 500;
    margin-inline-start: 0.15em;
    letter-spacing: 0;
  }
  .pie-total span {
    font-size: 11px;
    color: var(--secondary-text-color);
  }
  .heat-scale {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding: 2px 12px 8px;
    color: var(--secondary-text-color);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .heat-scale i {
    width: 96px;
    height: 6px;
    border-radius: 3px;
  }
  .heat-scale.states {
    flex-wrap: wrap;
    column-gap: 14px;
    row-gap: 4px;
  }
  .heat-scale .state-key {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .heat-scale .state-key i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
  }
  .heat-scale .state-key i.striped {
    background: repeating-linear-gradient(
      135deg,
      var(--secondary-text-color) 0 1px,
      transparent 1px 4px
    );
    opacity: 0.7;
  }
  .axis-unit {
    position: absolute;
    top: 4px;
    transform: translateX(-50%);
    color: var(--secondary-text-color);
    pointer-events: none;
    white-space: nowrap;
    line-height: 1.2;
  }
  .item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-width: 0;
    transition: opacity var(--cec-fast) ease;
  }
  .item button {
    height: auto;
    padding: 0 2px;
    border-radius: 6px;
    text-align: left;
  }
  /* A long tap picks out the line, so the phone's own long-press menu and text selection stay out of the way. */
  .item.holdable .value {
    -webkit-touch-callout: none;
    user-select: none;
  }
  .item .value {
    color: var(--primary-text-color);
    font-size: var(--value-size, 22px);
    font-weight: 500;
    line-height: 1.15;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
  }
  .item .unit {
    font-size: 0.55em;
    font-weight: 500;
    margin-left: 0.2em;
    letter-spacing: 0;
  }
  .item .stretch {
    display: block;
    font-size: var(--name-size, 12px);
    font-weight: 400;
    letter-spacing: 0;
    color: var(--secondary-text-color);
  }
  .item .value.text {
    font-size: calc(var(--value-size, 22px) * 0.72);
  }
  /* The value whose line is picked out sits on a track; the others keep full contrast. */
  .item.focus {
    background: var(--cec-hover);
    border-radius: 6px;
  }
  /* The name is the last child, or the value when names are hidden, so a hidden name still leaves the colour somewhere. */
  :is(.color-value, .color-both) .item .value,
  :is(.color-name, .color-both) .item > :last-child {
    color: var(--value-color, var(--item-color));
  }
  :is(.color-dot, .color-line) .item > :last-child::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    border-radius: 50%;
    background: var(--item-color);
    vertical-align: 0;
  }
  .color-line .item > :last-child::before {
    width: 14px;
    height: 3px;
    border-radius: 2px;
    vertical-align: middle;
  }
  .color-bar_bottom .item {
    border-bottom: 3px solid var(--item-color);
    border-radius: 0 0 2px 2px;
    padding-bottom: 2px;
  }
  /* Where the value sits relative to the name. */
  .pos-below .item {
    flex-direction: column-reverse;
  }
  /* A state's time lines go under its value and name, whichever comes first. */
  .item .times {
    padding: 0 2px;
    text-align: left;
  }
  .pos-below .item .times {
    order: -1;
  }
  /* The name lines up with its value when one sits above the other, and so do the time lines under a state. */
  .name-center:is(.pos-above, .pos-below) .item {
    align-items: center;
  }
  .name-center:is(.pos-above, .pos-below) .item :is(button, .times) {
    text-align: center;
  }
  .name-right:is(.pos-above, .pos-below) .item {
    align-items: flex-end;
  }
  .name-right:is(.pos-above, .pos-below) .item :is(button, .times) {
    text-align: right;
  }
  .values.below {
    padding: 6px 0 0;
  }
  .pos-left .item,
  .pos-right .item {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 6px;
  }
  .pos-right .item {
    flex-direction: row-reverse;
  }
  .pos-left .item .times,
  .pos-right .item .times {
    flex-basis: 100%;
  }
  .item .name {
    color: var(--secondary-text-color);
    font-size: var(--name-size, 12px);
    line-height: 1.4;
    max-width: 16em;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* WCAG 2.2 asks for targets at least 24 px high; a button keeps its text centred. */
  @media (pointer: coarse) {
    .item .name {
      min-height: 24px;
    }
  }
  .item.faded :is(.value, .times) {
    opacity: 0.45;
  }
  .item.faded .name {
    text-decoration: line-through;
  }
  .item .problem {
    color: var(--secondary-text-color);
  }

  /* Chart */
  .chart-wrap {
    position: relative;
    flex: 1 1 var(--chart-height, 250px);
    min-height: min(120px, var(--chart-height, 250px));
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }
  .drag-pan {
    cursor: grab;
  }
  .drag-pan:active {
    cursor: grabbing;
  }
  .drag-zoom {
    cursor: crosshair;
  }
  .chart {
    position: absolute;
    inset: 0;
    transition: opacity 0.2s;
  }
  .chart.dim {
    opacity: 0.45;
  }
  /* Before the chart in the markup, so an effect that plays behind passes under the lines and bars. */
  .effects {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  /* An effect that plays in front. Fireworks do unless their layer says otherwise: behind a filled chart they would not show. */
  .effects.front {
    z-index: 1;
  }
  .effects-note {
    position: absolute;
    top: 4px;
    right: 4px;
    z-index: 1;
    max-width: min(100% - 8px, 320px);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 2px 4px;
    padding: 6px 6px 6px 10px;
    font-size: 12px;
    line-height: 1.35;
    cursor: default;
    background: var(--card-background-color, #fff);
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.4));
    border-radius: var(--cec-radius);
  }
  .effects-note span {
    flex: 1 1 100%;
  }
  .effects-note button {
    height: 26px;
    font-size: 12px;
    background: var(--cec-tint);
  }
  .selection {
    position: absolute;
    top: 0;
    bottom: 22px;
    display: none;
    pointer-events: none;
    background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.12);
    border-left: 1px solid var(--cec-ring);
    border-right: 1px solid var(--cec-ring);
  }
  .loading-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    overflow: hidden;
    z-index: 3;
    border-radius: 1px;
    background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.15);
  }
  .loading-bar::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    width: 30%;
    border-radius: 1px;
    background: var(--primary-color);
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(340%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .loading-bar::before {
      animation-duration: 3s;
    }
    button,
    .item {
      transition: none;
    }
  }
  .tooltip {
    position: absolute;
    top: 8px;
    z-index: 4;
    pointer-events: none;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    border: 1px solid var(--divider-color);
    border-radius: 6px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    padding: 6px 8px;
    font-size: 12px;
    line-height: 1.5;
    white-space: nowrap;
  }
  .tooltip-time {
    color: var(--secondary-text-color);
    margin-bottom: 2px;
  }
  .tooltip-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .tooltip-row .key {
    width: 12px;
    height: 2px;
    border-radius: 1px;
  }
  .tooltip-stretch {
    color: var(--secondary-text-color);
    padding-left: 18px;
  }
  .tooltip-name {
    flex: 1;
    margin-right: 8px;
  }
  .message {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    pointer-events: none;
    color: var(--secondary-text-color);
    font-size: 14px;
    text-align: center;
    padding: 0 16px;
  }
  .message svg {
    width: 28px;
    height: 28px;
    opacity: 0.55;
  }
  .message small {
    font-size: 12px;
    max-width: 36em;
  }
  .message button {
    pointer-events: auto;
    margin-top: 4px;
    height: 32px;
    padding: 0 16px;
    background: var(--cec-track);
    box-shadow: inset 0 0 0 1px var(--divider-color);
  }
  /* Windows high contrast and other forced colours: the panels keep an edge, and the dot on Now a ring. */
  @media (forced-colors: active) {
    .toolbar,
    .menu,
    .popover,
    .tooltip {
      border: 1px solid CanvasText;
    }
    /* Backgrounds and shadows are forced away: the dot on Now becomes a ring, filled while live. */
    .now::before {
      box-sizing: border-box;
      border: 1.5px solid CanvasText;
    }
    .now.live::before {
      background: Highlight;
      border-color: Highlight;
    }
  }
`;
