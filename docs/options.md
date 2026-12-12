# Options

The visual editor covers every option except those marked YAML only. In YAML, only `type` and `entities` are required.

## Visual editor

![The visual editor's Chart tab beside the card](images/editor.png)

Edit the card from the dashboard editor like any built-in card. A search box at the top finds a setting by its name, its help text or its YAML key, in every tab, and lists each match with its tab and group. The Help text button beside the box hides the explanations under the settings and brings them back; the choice is remembered in that browser. The editor has four tabs:

| Tab | What it holds |
|---|---|
| Chart | Chart type, as a row of pictures. Bars (shown for bar charts): the length of each bar and stacking. Entities: the Add an entity box, then the entities in order, each with its colour; drag the handle to reorder (or focus it and use the arrow keys), select a row to open the entity's page, and the bin removes. Title. The entity page has Draw from (the recorded history, or a list in one of the entity's attributes, with Values to draw for the keys in each item) and Draw as (line, bars, timeline strip or band, chosen for each entity). Below them are folding sections: Line (shape, type, width and fill, the shaded range behind the line, marks on its lowest and highest point, and colour thresholds: a value and a colour for each, with add and remove, and a blend slider once there is one), Where it shows, Number and unit, and Scale and data (scale, the value drawn on long windows, time shift, Average over for a line, and Divide by for a ratio). Timelines and bands get a colour picker per state (states from the last 30 days, and any you add). |
| Time | Starting window. Toolbar: its position (top, bottom or off) and a picture of the toolbar, where tapping a part switches it on or off. Dragging: what dragging across the chart does. Quick ranges (the seven standard lengths at the top of the Presets menu; tap to show or hide) and Menu entries (the nine presets, the same way), each with a Change order button that opens the list as rows with drag handles, which also move with the arrow keys. Quick ranges add lengths with "Past [number] [unit] Add length"; menu entries choose Past or Next, so a length can run into the future ("Next day"). Added lengths follow the standard ones in an amber shade, switch on and off, and × deletes them. |
| Style | Folding groups: Values row (above or below the chart, row alignment, value position, name alignment, entity colour, value and name text size, space between values, show names, line focus), Height and spacing, Lines and tooltip (line width, faded line opacity, the now line, floating tooltip, rescaling), Axes (time labels and their size, vertical grid lines, value labels and their size, units above the axes, starting at zero, horizontal grid lines), Scales (for the left and the right side, the unit whose numbers show there, or none, that unit's lowest and highest value, and a Linear or Log choice, left out for stacked bars and area charts), Reference lines (value, name, colour, line type and scale of each line), Timeline strips (strip height, names above the strips, states written inside) and Shape and toolbar (corner radius, the toolbar's background and its colour). |
| Data | Long windows (the value drawn on long windows for every entity), then folding groups: Data source, Performance (lightweight mode and animations) and CSV export. |

A setting that differs from its default has a small reset button at its start, labelled with the value it returns to, such as "Reset Chart height to 250 px". The same holds for the toolbar parts, the two range lists, and on an entity's page the values to draw and the state colours. A group's header has one that resets the group. The Data tab ends with the card's version, then Reset all settings, which asks first, then puts every setting back, keeping the title, the entities and what defines each entity's data. It then reads Undo until the card is saved or the editor is cancelled; Undo gives back the settings from just before Reset all and drops changes made since.

The editor saves only what differs from the defaults, so the YAML stays short, and it keeps any option it does not show.

## Card options

| Option | Default | Description |
|---|---|---|
| `entities` | required | List of entities (see below). |
| `title` | none | Card title. |
| `chart_type` | `line` | `line`, `area` (stacked), `bar`, `pie`, `donut` or `heatmap`. With `line`, `area` and `bar`, each entity can be drawn its own way with its `type`, so lines can share the chart with timeline strips, bands or bars. In a pie, donut or heatmap `type` only decides whether an entity counts as numbers or as states. See [Chart types](chart-types.md). |
| `period` | `auto` | Length of each bar: `15minute`, `hour`, `day`, `week`, `month`, `quarter` or `year`. Automatic uses hours for windows up to two days, days up to 45 days, weeks up to 200 days, then months; it never picks `15minute`, `quarter` or `year`. Bars start at :00, :15, :30 and :45 (`15minute`), on 1 January, April, July and October (`quarter`) or on 1 January (`year`), all in local time. `15minute` reaches back as far as the recorder keeps 5-minute statistics and raw history. `quarter` and `year` add up monthly statistics. |
| `stacked` | `false` | `true` stacks bars on the same scale. |
| `timeline_row_height` | `22` | Height of each timeline strip in pixels. |
| `timeline_names` | `true` | The entity name above each strip. `false` hides every strip name; for one strip, set `show_name: false` on its entity. |
| `timeline_labels` | `true` | The state written inside each part of a strip that is wide enough. |
| `default_range` | `24h` | Window when the card opens: a quick range (`6h`, `7d`), a span (`-12h+60h`, `today+72h`) or a preset (`today`, `this_week`, `last_month` …). See [Windows across the past and the future](usage.md#windows-across-the-past-and-the-future). |
| `quick_ranges` | `[1h, 6h, 12h, 24h, 7d, 30d, 1y]` | Quick ranges at the top of the Presets menu: lengths (a number followed by `m`, `h`, `d`, `w`, `mo` or `y`, such as `45m` or `6d`), spans (`-12h+60h`) or presets. The order saved is the order shown; the editor's Change order moves them. |
| `unused_quick_ranges`, `unused_presets` | none | Lengths you added in the editor and switched off; the editor keeps them so you can switch them on again. The card ignores them. |
| `presets` | all nine presets | Menu entries, the same kinds as `quick_ranges`. A length with a plus sign, such as `+1d` ("Next day"), starts now and runs into the future, for forecasts. The presets are `today`, `yesterday`, `tomorrow`, `this_week`, `last_week`, `this_month`, `last_month`, `this_year` and `last_year`. The order saved is the order shown. |
| `toolbar_position` | `top` | `top`, `bottom` or `off`. |
| `show_range_label` | `true` | The dates and times in the middle of the toolbar. Turned off, their space stays empty, so nothing else moves into it. |
| `show_arrows` | `true` | The previous and next arrows. |
| `show_now_button` | `true` | The Now button. |
| `show_quick_ranges` | `true` | The quick ranges (1h, 6h…) at the top of the Presets menu. |
| `show_presets_menu` | `true` | The Presets menu, which holds the quick ranges, the menu entries and Custom…; turned off, none of them are shown. |
| `show_download` | `true` | The download button. With every toolbar control off, the toolbar row goes. |
| `drag_action` | `pan` | What dragging across the chart does: `pan` moves the time window, `zoom` selects a part to zoom into. |
| `corner_radius` | `20` | How round the toolbar, its buttons, the Presets menu's quick ranges and the cursor's time label are, from `0` (square) to `20` pixels. The menu and the date popover are rounded less and only become squarer below that. The chart's bars, status strips, heatmap cells and pie and donut slices follow it in proportion: `20` draws their usual corners of up to 4 pixels, `0` makes them square. |
| `toolbar_background` | `true` | The faint capsule behind the toolbar buttons. |
| `toolbar_color` | the theme's | The capsule's colour, as CSS text or `[r, g, b]` from the editor's colour picker. |
| `values_placement` | `above` | The values row `above` or `below` the chart. |
| `value_position` | `above` | Where each value sits relative to its name: `above`, `below`, `left` or `right`. |
| `values_color` | `value` | Where each entity's colour shows in the values row: `value`, `name`, `both`, `dot` or `line` before the name, or `bar_bottom`, a bar under each value and its name. Text in the colour is made darker or lighter where the plain colour would be hard to read. |
| `name_align` | `left` | How each name lines up with its value when one sits above the other: `left`, `center` or `right`. |
| `value_size` | `22` | Value text size in pixels; the unit is drawn at 60 % of it. |
| `name_size` | `12` | Name text size in pixels. |
| `values_align` | `left` | Row alignment, how the entities spread across the card: `left`, `center`, `right`, `spread` (first and last at the edges) or `even` (the same room around each). |
| `values_gap` | `18` | Space between one entity's value and the next, in pixels. |
| `show_names` | `true` | The entity names with the values. `false` shows the values or states alone; hovering a value then shows whose it is. Tapping a name is what fades an entity, so without names entities cannot be faded by tapping. |
| `line_focus` | `true` | Resting the mouse on a value, or moving keyboard focus to it, dims the other lines to 20 % and marks the value with a track behind it. On a touch screen a long tap does (see `value_hold_action`), and a second long tap brings the other lines back. `false` turns it off, and the `line_focus` choice of the two settings below does nothing. |
| `value_tap_action` | `more_info` | What a click, a short tap or Enter on a value does: `more_info`, `line_focus` (picks out the line, again to undo) or `none`. |
| `value_hold_action` | `line_focus` | What a long tap (500 ms, touch only) on a value does, same choices. With `none`, or with `line_focus` where no line can be picked out (line focus off, a pie, donut or heatmap chart, or an entity with `show_in_chart: false`), the phone's own long press is left alone; otherwise it shows no menu or text selection on a value. |
| `y_padding_top` | `5` | Space above the highest value, as a percentage of the value range. `0` puts the highest value on the top edge. |
| `y_padding_bottom` | `5` | Space below the lowest value, as a percentage of the value range. |
| `x_padding_left` | `0` | Space before the start of the window: a percentage of the window (`5`) or a length (`30m`). |
| `x_padding_right` | `0` | Space after the end of the window, the same way. On rolling windows it brings the now line into view. The older name `now_offset` still works. |
| `height` | `250` | Chart height in pixels. Timeline strips add their own height under it. |
| `line_width` | `2` | Width of every line, in pixels. An entity's own `width` replaces it for that entity. |
| `faded_opacity` | `0.1` | Opacity of a faded line, from 0 to 1. |
| `fade_rescale` | `false` | `true` rescales the y-axis to the lines that are not faded. Has no effect on an axis that includes zero (`y_axis_zero`, or bars). A line that is `0` throughout the window gets an axis from `0` to `1`, as it does without `fade_rescale`. |
| `tooltip` | `false` | `true` adds a floating box beside the cursor line with the value of each line drawn at that moment. Entities shown only in the values row, and lines with nothing at that moment (a forecast for another day, a measurement after now), are left out. The values row then keeps showing the current values instead of following the cursor. |
| `lightweight` | `true` | Lightweight mode: no animations, live redraws at most every 10 seconds. `false` allows animations and redraws up to once a second. |
| `animation` | off in lightweight mode | Turns animations on or off regardless of `lightweight`. Stays off on devices set to reduce motion. |
| `show_now_line` | `true` | Thin dashed line at the present. |
| `x_axis_show` | `true` | Time labels under the chart. |
| `x_axis_label_size` | `11` | Time label size in pixels. |
| `x_axis_grid` | `none` | Vertical grid lines at each time label: `dashed`, `solid` or `none`. |
| `y_axis_show` | `true` | Value labels beside the chart. |
| `y_axis_label_size` | `11` | Value label size in pixels. |
| `y_axis_grid` | `dashed` | Horizontal grid lines at each value label: `dashed`, `solid` or `none`. The older name `grid_style` still works. |
| `y_axis_units` | `false` | Writes each scale's unit above it, centred over its numbers. |
| `y_axis_zero` | `false` | Every axis includes zero. Turns off `fade_rescale`: zero stays on the axis. |
| `csv_separator` | `,` | One character, or `tab`. |
| `csv_decimal` | `.` | `.` or `,`. |
| `csv_fill` | `blank` | `blank` or `previous`. |
| `data_source` | `auto` | `auto`, `history` (always raw history) or `statistics` (always statistics). |
| `statistic` | average | What long windows (drawn from statistics) show per period for every entity: `mean` (average), `min` (lowest) or `max` (highest). Energy and water meters keep their reading. An entity's own `statistic` overrides it. |
| `raw_max_hours` | `24` | Longest window drawn from raw history. |
| `five_minute_max_days` | `10` | Longest window drawn from 5-minute statistics. |
| `hourly_max_days` | `90` | Longest window drawn from hourly statistics. |
| `y_axes` | none | Settings per scale, picked by `id`: `left` for the first unit among the entities, `right` for the second, a name given in an entity's `y_axis`, or `unit:` and the unit (`unit:W`) for the third and later units. `min` and `max` fix the range instead of fitting the values, for example `[{ id: left, min: 0, max: 60 }, { id: right, max: 3000 }]`: any number in that scale's unit. A maximum that is not above the minimum is ignored. `side` (`left`, `right` or `none`) sets where a scale's numbers show. By default the first unit's scale is on the right, the second's on the left, and the others show no numbers; `[{ id: left, side: left }, { id: right, side: right }]` swaps the two. Each side shows one scale: a side set here takes it from the scale that has it by default, which then shows no numbers, and of two scales set to one side the first keeps it. A scale without numbers still draws its lines to its own range. The editor sets this under Style, Scales: for each side, the unit shown there and its range; picking the other side's unit swaps the two. `scale: log` draws a scale logarithmically (linear unless set), for values that span several powers of ten: values at or below zero become gaps, and `y_axis_zero`, `y_padding_*` and a `min` of 0 or less do not apply to that scale. `fade_rescale` still fits it to the bright lines, without padding. A reference line or range band at or below zero on a log scale is left out; bars stand on the bottom edge, and a bar at or below zero is not drawn. The card refuses `stacked: true` or `chart_type: area` together with a log scale, because stacked values add up and a log scale cannot show the sum. The editor sets `scale` under Style, Scales, with a Linear or Log choice for each side that shows a scale; Linear removes the key, and the choice is left out while `stacked` or `chart_type: area` is set. |
| `reference_lines` | none | Flat lines across the chart at fixed values, such as a target or a limit, drawn under the entity lines. A list of entries: `value` (a number, required), `name` (written above the line's left end; none by default), `color` (the secondary text colour by default), `line_style` (`dashed` by default, `dotted` or `solid`) and `y_axis` (the id of the scale the value is read on, as for `y_axes`; the first scale by default, which is also used when no entity draws on the id given). For example `[{ value: 21, name: Target, color: '#e53935' }, { value: 3, line_style: solid, y_axis: right }]`. An automatic scale also fits the lines; a range fixed in `y_axes` does not move, so a line outside it is off the chart. Not part of the values row, the tooltip or the CSV file. The editor sets this under Style, Reference lines: a list with add and remove, and Reset all settings removes it. |

## Entity options

| Option | Default | Description |
|---|---|---|
| `entity` | required | Entity ID. |
| `divide_by` | none | A meter, or a list of meters added together, whose rise divides this meter's rise: a ratio such as a heat pump's COP. See [Ratios](chart-types.md#ratios-such-as-a-heat-pumps-cop). |
| `add` | none | With `divide_by`: further meters whose rise is added to this one's before dividing. |
| `min_divisor` | 50 Wh for energy meters | With `divide_by`: the smallest divisor rise, in the first divisor's unit, for which a period shows a ratio. Other units count anything above zero. |
| `attribute` | none | Draw values from a list kept in an attribute instead of the recorded history, such as a solar forecast: `{ name, values }`, with one entry per value to draw (`key`, and optionally `name`, `color`, `line_style`, `fill`, `fill_opacity`, `show_in_header`). An attribute that holds a single number, such as `attribute: threshold`, is drawn from its recorded history instead. See [Forecasts and other lists](chart-types.md#forecasts-and-other-lists-from-attributes). |
| `type` | automatic | How the entity is drawn, for each entity on its own in line, area and bar charts: `line`, `bar`, `timeline` or `band`. Automatic draws numbers as lines (bars in a bar chart) and text or on/off states as a timeline strip. Not used with `attribute`. |
| `state_colors` | automatic | Colours for states of a timeline or band, such as `{ standby: "#9e9e9e", defrost: "#3987e5" }`. |
| `on_states` | all but quiet states | For bands: the states that shade the chart, such as `[heat, defrost]`. |
| `name` | friendly name | Name under the value. |
| `color` | from the palette | Any CSS colour for the line and the value. |
| `unit` | the entity's unit | Unit shown after the value. |
| `multiply` | none | Multiplies every value of the entity (lines, bars, pies, the values row and the CSV), for a unit the card cannot convert: `1000` shows a sensor in kW as W, with `unit: W` to match, and `-1` flips a sign. W and kW, Wh and kWh are converted without it. |
| `curve` | `smooth` | `smooth`, `straight` or `step`. |
| `line_style` | automatic | `solid`, `dashed`, `dotted` or `none` (no line, only its fill or shaded range). Automatic is solid, and dashed from the ninth entity on. |
| `fill` | `false` | Fill under the line, fading downwards unless `fill_opacity` is set. |
| `fill_opacity` | fading | 0 to 1: an even fill at this opacity, such as `0.35`, instead of a fill that fades downwards. |
| `width` | the card's `line_width` | Line width in pixels, for this entity only. |
| `y_axis` | by unit | `left` (the first unit's scale), `right` (the second unit's scale), or any other name for a separate scale, without numbers unless `y_axes` gives it a `side`. By default each unit gets its own scale: the first unit's numbers show on the right, the second's on the left, and further units have none. Units of one family, such as W and kW, share a scale in the first one's unit; the others are converted for drawing. |
| `decimals` | the entity's display precision; 2 for a ratio | Decimal places for the value. |
| `show_in_header` | `true` | `false` hides the entity from the values row; its line stays. |
| `show_in_chart` | `true` | `false` keeps the entity in the values row only, with its current value: no line, no scale of its own, nothing loaded. For totals or a forecast's remaining energy shown beside lines in another unit. |
| `time_shift` | none | Moves the entity in time: `-8h` draws, at each moment, the value from 8 hours earlier, so its points move 8 hours later; `+30m` (or `+30min`) moves them 30 minutes earlier. Shifts in `d` or `w` move by calendar days and keep the clock time, also across a clock change: `-1d` draws yesterday's 07:00 at 07:00 today. Shifts in `h` or `m` move by the exact length, so `-24h` lands an hour off across a clock change. Lines, bars, lists and the values row follow, and so does the CSV. Not with `divide_by`. |
| `show_unit` | `true` | `false` leaves the unit off the value above the chart and in the tooltip. |
| `show_name` | `true` | `false` shows this entity's value or state without its name, and a timeline strip without the name above it. When every strip has it off, the space above the strips is not reserved. |
| `faded` | `false` | Start with the line faded (YAML only). |
| `show_range` | `false` | `true` shades the lowest to highest value of each period behind the line, in the line's colour, at `fill_opacity` (0.18 if unset). Drawn from statistics only, so a window that uses raw history, a meter and a stacked area chart show no band. See [Range behind a line](chart-types.md#range-behind-a-line). |
| `average_over` | off | A length such as `1h`, `30min` or `1d`. The line is drawn as the average over that length before each point, so `1h` shows each point as the mean of the hour that ended there. Values count for the time they held, not once per reading, and a gap (unavailable or unknown) is left out of the average, not counted as zero. The average runs over the whole loaded series, so the line does not change with the card's width, and the card loads that length before the window as well, so the average at the left edge covers the whole length. On hover, the values row and tooltip show the drawn value; the values row without hover shows the current state, and the CSV keeps the raw values. Lines only (raw history and averaged statistics): bars, strips, bands, pies, heatmaps, ratios and attribute lists ignore it. `show_range` keeps the raw lowest and highest values. After the last reading the line runs on to the present with that reading still counting, so an hour after a sensor drops to 0 and stays there, a `1h` average shows 0. |
| `show_extrema` | `false` | `true` marks the lowest and the highest point of the line in view with a dot and a label: the value with its unit, and the time. The markers follow the part of the line on screen, so they move as you drag and zoom. They use what the line draws: with `average_over` the moving average, and on a log scale values at or below zero are not extremes. A shifted row (`time_shift`) is marked where its line is drawn. A flat line gets one marker. A label near an edge of the plot turns to the other side of its dot or inwards, so it stays inside the plot; labels of two rows that would cover each other move apart. The PNG download includes them. Not part of the values row, the tooltip or the CSV file. Lines only: bars, strips, bands, pies, heatmaps, ratios, attribute lists and stacked areas ignore it. |
| `color_thresholds` | none | Colours the line by value: the part of the line at or above a threshold's `value` takes its `color`, up to the next threshold, and the part below the lowest threshold keeps the row's own `color`. A list of entries, each with `value` (a number) and `color` (any CSS colour, including `var(--name)`); the card sorts them by value. For example `[{ value: 20, color: '#e53935' }, { value: 25, color: orange }]` on `sensor.demo_temperature` draws the line red from 20 up to 25 and orange from 25 up. The edges are hard unless `color_thresholds_blend` is set, and sit where the scale puts each value on screen, so they move when the scale does (a drag, a zoom, or `fade_rescale` with a faded row). Values are in the row's own unit, as in its tooltip, also when the row is drawn converted to its scale's unit (kW on a W scale). On a log scale a threshold at or below zero colours the whole line. Only the line itself changes: the fill under it, the live dot, the `show_extrema` dots, the values row and the tooltip keep the row's `color`. Lines only: bars, strips, bands, pies, heatmaps, ratios, attribute lists and stacked areas ignore it. |
| `color_thresholds_blend` | 0 | A number from 0 to 100 (per cent): how much of the band below each threshold fades into the colour below it. At a threshold's own value the line has that threshold's full colour; over the given share of the band beneath it, down to the next threshold, the colour fades into the one below. 0 keeps the hard edges. 100 fades continuously from each threshold to the next lower one. The band below the lowest threshold runs down to the bottom of the chart area, where a fade of 100 reaches the row's own `color`. A threshold that lies off the chart keeps the fade at its true size, so the part in view shows the colour it would have. Like the edges, the fade is measured on screen and follows the scale. The editor shows it as a slider under the colour thresholds, once the entity has one. Needs `color_thresholds`; only the line fades, as above. |
| `statistic` | the card's choice | This entity's value per period on long windows: `mean` (average), `min` (lowest), `max` (highest), or `state` (meter reading, for energy and water meters). |

The default colours are eight hues in an order chosen so that neighbouring lines stay distinguishable with colour-vision deficiency, with separate shades for light and dark themes. From the ninth entity on, the colours repeat with dashed lines.
