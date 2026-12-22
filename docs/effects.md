# Effects

An effect is a small animation that plays over the chart on chosen days. The card comes with two, Santa and Fireworks, and others can be added as a short text in JSON. That text is data only: shapes, colours and days. The card never runs it as code, never loads anything from an address in it, and refuses any text that holds something outside the format on this page.

![The effect maker with the built-in Santa open: the form on the left, the drawing with its list of shapes under it, and on the right the chart it plays on and the finished text.](images/effect-maker.png)

Effects are new in this version of the card. The format is version 1, the number in `chart_explorer_effect`: an effect made now keeps working in later versions of the card, and a later format with more kinds of effect gets a number of its own.

Related pages: [Options](options.md) for the settings that choose and time the effects.

## Two kinds of effect

| `kind` | What plays | What you supply |
|---|---|---|
| `bursts` | Fireworks over the chart, like the built-in Fireworks. | 1 to 12 colours. No drawing. |
| `rider` | A drawing that comes in from one side, rides along a line or lands on a bar, and leaves, like Santa. | One drawing, and a second small one if the rider should leave something behind, as Santa leaves presents. |

Both kinds can carry a greeting in `words`. A rider tows it on a banner; bursts form it with the sparks of one more burst.

## Adding an effect to a card

1. Copy the effect's text, from the first `{` to the last `}`.
2. Open the card's editor and its Effects tab.
3. Press Add an effect under the list, paste the text into the box and press Add effect.
4. The editor asks whether to add it. After Add effect the box closes and the effect joins the end of the list, ticked. Drag it to its place and save.

When the text does not fit the format, a line under the box names the first field that is wrong, such as `sprite.shapes[0].d`. For an effect written in a later format than the card reads, the line says that the effect needs a newer version of the card.

Effects written by other people are shared in the Effects category of the repository's Discussions tab on GitHub. Read an effect's days before adding it: an effect without `dates` plays every day.

## Making an effect with the effect maker

The effect maker is a web page on the card's GitHub Pages site; the [README](../README.md#documentation) links to it. The page is one file with everything in it: it sends nothing and loads nothing from other sites, and a copy saved with the browser's Save link as works without a connection.

1. **The effect.** Choose A rider or Bursts, then fill in the name and the id. The id is lower-case words joined by `-`, such as `paper-boat`. Add words if it should carry a greeting, and press Add days unless it should play every day. Where it plays can stay on The card decides; its other two choices put the effect in front of the chart or behind its lines and bars.
2. **The drawing.** For a rider, open an SVG file under the tab The rider, or drop the file on the page. The tab What it leaves behind takes the optional second drawing. For bursts this step is a row of colours.
3. **How it plays.** The chart on the right plays the effect with the card's own code. Tick Bars and Dark to see it on a bar chart and on a dark theme.
4. **The effect's text.** Press Copy and paste the text into the card as described under [Adding an effect to a card](#adding-an-effect-to-a-card). While something is wrong, a note above the text says what, and the text stays empty.

## What to look for in a drawing

The card shows a rider between 22 and 40 pixels high, depending on the card's height. A drawing that reads well at the size of a small icon works; a detailed illustration does not.

- **A side view, facing right.** The card mirrors the drawing when it travels to the left.
- **No letters or numbers in the drawing.** Mirrored, they read backwards. Put the greeting in Words: the banner is never mirrored.
- **The part that touches the chart at the very bottom.** Feet, wheels or runners sit on the bottom edge, with no shadow or empty space under them. That edge rides on the line or lands on the bar.
- **Few, large shapes.** A card takes 40 shapes and 3,000 characters of path for the rider. The built-in sled has 10 shapes and 332 characters.
- **Plain colours.** The format has no gradients, shadows, blur or see-through colours.
- **Colours that show on white and on dark.** A white shape needs an outline to be seen on a light theme, and a black one on a dark theme.
- **Shapes only.** Photos and other embedded pictures cannot be used, and text has to be turned into paths.
- **A file you may share.** An effect posted in Discussions is public, so check the licence of a drawing that is not your own.

The second drawing, the one a rider leaves behind, has room for 400 characters of path: one to three simple shapes, such as a drop, a star or a parcel.

### Saving the file from a drawing program

The page's size does not matter: the effect maker crops the file to its shapes and scales them. Before saving:

- Turn text into paths. In Inkscape: Path, Object to Path.
- A picture traced from a photo or a scan holds thousands of points. Simplify it in the drawing program first. In Inkscape: Path, Simplify.
- Shapes of one colour that touch can be merged into one. In Inkscape: Path, Union.
- The card sets how thick outlines are: 0.5 units on a filled shape and 1.6 units on a shape without a fill, in a box that the effect maker makes 32 units high for a rider. Where a thick outline matters, turn it into a shape of its own. In Inkscape: Path, Stroke to Path.

## What the effect maker does with an SVG file

| In the file | In the effect |
|---|---|
| Paths, rectangles, circles, ellipses, lines, polylines and polygons | Kept, as paths. |
| Groups, and shapes that are moved, turned, scaled or skewed | Kept, in the place where they are seen. |
| Colours written as names, `rgb()` or hex, on the shape, on its group or in the file's style sheet | Kept, as hex colours. |
| A shape with no colour set | Filled black, as SVG does. |
| Hidden shapes | Left out. |
| Gradients and patterns | Plain grey, with a note. Change the colour in the list of shapes. |
| See-through colours | Drawn solid, with a note. |
| Outline thickness | Dropped: the card sets it. |
| Text, embedded pictures, copies made with `use` | Left out, with a note that names them. |
| Clipping, masks and filters | Dropped, so a shape that was partly cut away shows whole. |
| Empty space around the drawing | Cropped. |

The notes appear under the buttons of the drawing panel. Read them after opening a file: each one names something that looks different from the original.

## When the drawing is too much for the card

The bar under the picture is green when the drawing fits and red when it does not, and the line under it gives the count of shapes and characters. A file opens with all its detail. Try these in order, watching the picture:

1. **Join neighbours of one colour.** The button appears when it can save shapes. The picture stays the same.
2. **Delete what cannot be seen.** Click a shape in the picture, or a colour dot to pick every shape of that colour, then press Delete. Larger shows the picture up to eight times its size for picking small shapes.
3. **Join into one shape.** Pick several shapes that can share a colour and join them. This is the way down from more than 40 shapes.
4. **Take out detail.** Move the slider to the right, or press Take out just enough to fit the card. A thin white line shows the drawing as it was. The slider smooths outlines; it does not reduce the number of shapes.
5. **Go back to the drawing program** when the picture no longer reads, and simplify it there.

Undo and Redo, or Ctrl+Z and Ctrl+Y, step through every change to a drawing.

## Checking the effect before sharing it

- Watch it come in from both sides: it starts from a side picked at random.
- Tick Bars, then Dark.
- Read the days in the text. Without `dates` it plays every day.
- Keep names and other personal details out of `name` and `author`.

To share it, post the JSON text in a code block in the Effects category, with a line on what it shows and its days.

## Writing an effect by hand

An effect is short enough to type. Bursts in three colours:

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

A rider with two shapes that leaves drops:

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

In a drawing written by hand, the top left corner of the box is `0 0`, and anything drawn more than two units outside the box is cut off. The card places the middle of the box's bottom edge on the line or bar.

## Seeing and changing an effect's text in the card

The braces button on an effect's row opens its text in the box. Change the text and press Add effect: with the same `id` it replaces the effect, with a new `id` it adds another, and the editor asks before either. The text of Santa and Fireworks comes with the ids `my-santa` and `my-fireworks`, because `santa` and `fireworks` belong to the built-in effects. Adding such a text leaves the built-in effect in the list. The effect maker opens the same texts under Start from an effect that exists.

The buttons above the box:

| Button | What it does |
|---|---|
| Undo, Redo | One step back or forward; Ctrl+Z and Ctrl+Y do the same while the box has the cursor. |
| Back to the text as it was opened | Drops every change made to this text. Undo brings them back. |
| Copy | Copies the text, for sharing or for a file of your own. |
| Clear the box | Empties the box. Undo brings the text back. |
| Close | Closes the box and keeps the text. A changed text that is not added yet shows as a coloured braces button on its row, or as Continue the new effect for a new one. |

Nothing in the box changes the card until Add effect is confirmed. Texts that are not added are dropped when the card's editor closes.

## Limits of a card

- A card keeps at most 10 added effects, and a pasted text can be up to 20,000 characters long.
- Pasting an effect whose `id` is already on the card replaces the older one. A card written in YAML with two effects of one `id` is refused.
- The bin button on an effect's row removes it. On Santa and Fireworks it takes the row off this card's list, and the reset arrow beside the list brings both back, ticked; added effects stay in the list through that reset, unticked. An item written in YAML that does not fit the format has a row of its own in the list, naming the field that is wrong, with a bin button.
- Rows stay where they are put: unticking an effect leaves it in its place, and it plays from there once ticked again.

## Fields

Every key is listed here; a text with any other key is refused.

| Key | Required | Value |
|---|---|---|
| `chart_explorer_effect` | yes | The format's version: the number `1`. |
| `id` | yes | The name used in the card's `effects` list: up to 30 lower-case letters and digits, in words joined by `-`. Not `off`, `santa` or `fireworks`. |
| `name` | yes | The name shown in the editor's list, up to 40 characters, without `<` or `>`. |
| `author` | no | Who made it, up to 40 characters, without `<` or `>`. |
| `dates` | no | 1 to 12 entries, each one day as `MM-DD` or a span as `MM-DD/MM-DD`, first and last day included. A span may run over New Year, as `12-31/01-01` does. Left out, the effect plays every day. |
| `kind` | yes | `bursts` or `rider`. |
| `colors` | for `bursts` | 1 to 12 colours. Not allowed with `rider`. |
| `sprite` | for `rider` | The drawing that rides. Not allowed with `bursts`. |
| `drop` | no | The drawing a rider leaves behind, in the same form as `sprite`. Not allowed with `bursts`. |
| `words` | no | Up to 30 characters of text, without `<` or `>`, such as `"words": "Happy Easter"`. A rider tows them on a banner; bursts get one more burst whose sparks form them, in two lines when there is a space to part them at. |
| `layer` | no | `front` or `behind`: in front of the chart, or behind its lines and bars. Left out, the card decides. |

A colour is `#` followed by 3 or 6 hexadecimal digits, such as `#fb0` or `#ffb300`. Colour names and `rgb()` are refused.

Santa tows `Merry Christmas` and Fireworks forms `Happy New Year` through `words`. A rider's banner waves and is never mirrored, so the words read the same in both directions; words drawn into a `sprite` read backwards when it travels to the left. The banner has its own light plate and red letters on every theme, and the words of bursts take the first colour of `colors` and, for a second line, the one from the middle of the list.

Left to the card, bursts play in front of the chart, because the bars or filled areas of a chart would hide them, and so does every effect with `words`, so the greeting can be read. A rider without words passes behind the lines and bars. `"layer": "front"` or `"layer": "behind"` sets it for one effect, whatever its kind and words.

## Fields of a drawing

`sprite` and `drop` have three keys:

| Key | Value |
|---|---|
| `width`, `height` | The size of the drawing's box, each a number from 4 to 200. The units are the drawing's own: the card scales every rider to the same height on screen. |
| `shapes` | 1 to 40 shapes, drawn in order, so later ones lie on top. The paths of all shapes together hold at most 3,000 characters in `sprite` and 400 in `drop`. |

Each shape has a path and at least one of the two colours:

| Key | Value |
|---|---|
| `d` | An SVG path, up to 2,000 characters: the path commands (`M`, `L`, `H`, `V`, `C`, `S`, `Q`, `T`, `A`, `Z` and their lower-case forms) and numbers. |
| `fill` | The colour inside the path. |
| `stroke` | The colour of the outline. |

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
