# Effects

The card comes with two effects, Santa and Fireworks. Others can be added to a card as a short text in JSON, called an effect here. An effect is data only: shapes, colours and days. The card never runs it as code, never loads anything from an address in it, and refuses any text that holds something outside the format below.

Related pages: [Options](options.md) for the settings that choose and time the effects.

## Adding an effect to a card

1. Copy the effect's text, from the first `{` to the last `}`.
2. Open the card's editor and its Effects tab.
3. Paste the text into the box under the sliders and press Add effect.
4. The effect joins the list, ticked. Drag it to its place in the order and save.

A card keeps at most 10 added effects, and a pasted text can be up to 20,000 characters long. Pasting an effect whose `id` is already on the card replaces the older one, and a card written in YAML with two effects of one `id` is refused. The bin button on its row removes it.

When the text does not fit the format, a line under the box names the first field that is wrong, such as `sprite.shapes[0].d`.

Effects written by other people are shared in the Effects category of the repository's Discussions tab on GitHub. Read an effect's days before adding it: an effect without `dates` plays every day.

## Two kinds of effect

| `kind` | What plays | Needs |
|---|---|---|
| `bursts` | Bursts in the effect's colours, over the chart, like Fireworks. | `colors` |
| `rider` | A drawing that comes in from one side, rides along a line or lands on a bar, and leaves, behind the lines and bars, like Santa. With `drop`, it leaves a small drawing behind along the way. | `sprite`, and `drop` if wanted |

### Bursts in three colours

```json
{
  "chart_explorer_effect": 1,
  "id": "gold-rain",
  "name": "Gold rain",
  "author": "example",
  "dates": ["06-21", "12-31/01-01"],
  "kind": "bursts",
  "colors": ["#ffd54f", "#ffb300", "#fff8e1"]
}
```

### A rider that leaves drops

```json
{
  "chart_explorer_effect": 1,
  "id": "paper-boat",
  "name": "Paper boat",
  "kind": "rider",
  "sprite": {
    "width": 40,
    "height": 24,
    "shapes": [
      { "d": "M2 14 L38 14 L30 23 L10 23 Z", "fill": "#eceff1", "stroke": "#546e7a" },
      { "d": "M20 1 L20 14 L32 14 Z", "fill": "#ffffff", "stroke": "#546e7a" }
    ]
  },
  "drop": {
    "width": 10,
    "height": 10,
    "shapes": [{ "d": "M5 1 C8 5 9 6 9 7.5 A4 4 0 0 1 1 7.5 C1 6 2 5 5 1 Z", "fill": "#4fc3f7" }]
  }
}
```

## Fields

Every key is listed here; a text with any other key is refused.

| Key | Required | Value |
|---|---|---|
| `chart_explorer_effect` | yes | The format's version: the number `1`. |
| `id` | yes | The name used in the card's `effects` list: up to 30 lower-case letters and digits, in words joined by `-`. Not `off`, `seasonal`, `santa` or `fireworks`. |
| `name` | yes | The name shown in the editor's list, up to 40 characters, without `<` or `>`. |
| `author` | no | Who made it, up to 40 characters. |
| `dates` | no | 1 to 12 entries, each one day as `MM-DD` or a span as `MM-DD/MM-DD`, first and last day included. A span may run over New Year, as `12-31/01-01` does. Left out, the effect plays every day. |
| `kind` | yes | `bursts` or `rider`. |
| `colors` | for `bursts` | 1 to 12 colours. Not allowed with `rider`. |
| `sprite` | for `rider` | The drawing that rides. Not allowed with `bursts`. |
| `drop` | no | The drawing a rider leaves behind, in the same form as `sprite`. Not allowed with `bursts`. |

A colour is `#` followed by 3 or 6 hexadecimal digits, such as `#fb0` or `#ffb300`. Colour names and `rgb()` are refused.

## Drawings

`sprite` and `drop` have three keys:

| Key | Value |
|---|---|
| `width`, `height` | The size of the drawing's box, each a number from 4 to 200. The units are the drawing's own: the card scales every rider to the same height on screen, between 22 and 40 pixels depending on the card's height. |
| `shapes` | 1 to 40 shapes, drawn in order, so later ones lie on top. The paths of all shapes together hold at most 3,000 characters in `sprite` and 400 in `drop`; the built-in sled uses 332 and its present 75. |

Each shape has a path and at least one of the two colours:

| Key | Value |
|---|---|
| `d` | An SVG path, up to 2,000 characters: the path commands (`M`, `L`, `H`, `V`, `C`, `S`, `Q`, `T`, `A`, `Z` and their lower-case forms) and numbers. |
| `fill` | The colour inside the path. |
| `stroke` | The colour of the outline. The outline is 0.5 units wide on a filled shape and 1.6 units wide on a shape without `fill`. |

The top left corner of the box is `0 0`, and anything drawn more than two units outside the box is cut off. The card places the middle of the box's bottom edge on the line or bar, so draw the part that touches the line along the bottom. Draw it facing right: the card mirrors it when it travels to the left.

A drawing program that saves SVG gives the paths: copy each `<path>` element's `d` and its colours, and use the `viewBox` width and height as the box. Other SVG elements, such as circles, text, gradients and images, have no place in the format; convert shapes to paths first.

## The same effect in YAML

The editor stores an added effect under `effects_packs` and its `id` in `effects`. Written by hand, the same card looks like this:

```yaml
type: custom:chart-explorer-card
entities:
  - sensor.living_room_temperature
effects:
  - santa
  - gold-rain
effects_packs:
  - chart_explorer_effect: 1
    id: gold-rain
    name: Gold rain
    dates: ["06-21", "12-31/01-01"]
    kind: bursts
    colors: ["#ffd54f", "#ffb300", "#fff8e1"]
```

## Sharing an effect

Post the JSON text in a code block in the Effects category, with a line on what it shows and its days. Effects are public once posted, so keep names and other personal details out of `name` and `author`.
