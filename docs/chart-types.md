# Chart types

`chart_type` picks the kind of chart; lines are the default. Entities whose states are words, such as a heat pump status or a door, draw as timeline strips or shaded bands in line, area and bar charts, and get pies and heatmaps of their own.

| `chart_type` | What it draws |
|---|---|
| `line` | One line per entity over time. |
| `area` | The lines stacked as filled areas, each on top of the one before; entities on the same scale add up, such as the power of several circuits. |
| `bar` | One bar per 15 minutes, hour, day, week, month, quarter or year (`period`, automatic by default). Meters such as energy show how much they rose in each bar; other entities their average. `stacked: true` stacks the bars instead of standing them side by side. |
| `pie`, `donut` | Each entity's share over the window: meters by how much they rose, other entities by their average. An entity with states gets a pie of its own showing the time spent in each state. |
| `heatmap` | One entity, the days of the window across and the hours of the day down. For a number, each hour is coloured by its value (for a meter, how much it rose in that hour), with a colour key from lowest to highest under the chart. For an entity with states, each hour takes the colour of the state that held longest in it, and the key lists the states. It shows the first entity that is not faded, so tapping names chooses which. |

The entity IDs below are examples; use your own.

## Lines

![Three temperature lines, the first filled](images/line.png)

```yaml
type: custom:chart-explorer-card
title: Temperatures
default_range: 24h
entities:
  - entity: sensor.flow_temperature
    name: Flow
    fill: true
  - entity: sensor.return_temperature
    name: Return
  - entity: sensor.outdoor_temperature
    name: Outdoor
```

Entities can also be listed as plain IDs: `entities: [sensor.flow_temperature, sensor.return_temperature]`. Entities with different units get their own scales: the first unit on the right, the second on the left.

**Live dots.** While the window includes the present, each line that reaches it ends in a dot in the line's colour, with a ring in the card's colour, and the now line carries one too. A window that ended earlier, a faded line, a stacked area, a line with `line_style: none`, an entity with `time_shift` and a value outside a fixed scale have no dot.

**Line focus.** Resting the mouse on a value above the chart, or moving keyboard focus to it, picks out its line: the other lines drop to 20 % opacity, and a track behind the value marks it. Moving away brings them back. On a touch screen a long tap on a value does the same and a second long tap brings the other lines back; `value_tap_action` and `value_hold_action` change what a short and a long tap do. Turn it off with `line_focus: false`.

## Stacked areas

![The power of the house and the heat pump stacked as filled areas](images/area.png)

```yaml
type: custom:chart-explorer-card
title: Power, stacked
chart_type: area
default_range: 6h
entities:
  - entity: sensor.house_power
    name: House
  - entity: sensor.heat_pump_power
    name: Heat pump
```

## Bars

![Energy per day for two meters, side by side](images/bar.png)

```yaml
type: custom:chart-explorer-card
title: Energy per day
chart_type: bar
default_range: this_week
entities:
  - entity: sensor.heat_pump_energy
    name: Heat pump
  - entity: sensor.hot_water_energy
    name: Hot water
```

Automatic bar lengths are hours for windows up to two days, days up to 45 days, weeks up to 200 days, then months; `period` fixes one, and is the only way to get 15 minutes, quarters or years:

```yaml
type: custom:chart-explorer-card
chart_type: bar
period: quarter
default_range: 1y
entities:
  - entity: sensor.demo_energy
```

Bar edges follow local time, also across a clock change. A meter's bar adds up its rise over the period; for other entities it is the average, each part weighted by its length. The values row shows the total of the bars on screen for a meter, and the bar under the cursor while you hover.

### Ratios, such as a heat pump's COP

![Daily COP bars for space heating, hot water and both together this week](images/cop.png)

`divide_by` turns a meter into a ratio: each bar is the meter's rise in that period divided by the rise of the meters named in `divide_by`, added together. A heat pump's heat delivered divided by its electricity used gives its coefficient of performance (COP). `add` names further meters added to the entity's rise first, such as hot water to space heating.

```yaml
type: custom:chart-explorer-card
title: Heat pump COP
chart_type: bar
period: day
default_range: this_week
entities:
  - entity: sensor.heat_pump_heat_space_heating
    divide_by: sensor.heat_pump_electricity_space_heating
    name: Heating
  - entity: sensor.heat_pump_heat_hot_water
    divide_by: sensor.heat_pump_electricity_hot_water
    name: Hot water
  - entity: sensor.heat_pump_heat_space_heating
    add: [sensor.heat_pump_heat_hot_water]
    divide_by: [sensor.heat_pump_electricity_space_heating, sensor.heat_pump_electricity_hot_water]
    name: Both
```

- **Window value:** the values row shows the ratio over the whole window: the sum of the meters' rises divided by the sum of the divisors' rises, never the average of the bars. While you hover, the bar under the cursor.
- **Units:** each meter is converted before adding up and dividing, so Wh and kWh mix. Units of one family give a plain number, shown without a unit unless `unit` sets one, such as `COP`; others give a unit such as kWh/m³. Ratios show two decimal places unless `decimals` says otherwise.
- **Quiet periods:** a bar stays empty when the divisor rose less than `min_divisor` in that period (in the first divisor's unit), so a nearly idle day shows no absurd ratio. Without it the minimum is 50 Wh (0.05 kWh) for energy meters, and anything above zero for other units.
- **Signs:** a meter that dips, such as heat delivered during a defrost, lowers its period's rise.
- **Meters only:** the entity, the meters it adds and its divisors must be meters with a running total (a state class of total or total increasing). A measurement, such as power in W, leaves the row empty, and the card says which entity it is.
- **Line charts** show the ratio so far: at the end of each period, the ratio from the window start ("COP so far today"), ending at the window value. `type: line` draws it over a bar chart too. Stacked areas and stacked bars never stack ratios, and pies, donuts and heatmaps leave them out.

![A line through the day: the COP from midnight up to each hour, in a dark theme](images/cop-line.png)

## Pie and donut

![The time a heat pump spent in each state over a week](images/pie.png)

![Each meter's share of the energy, and the time in each state](images/donut.png)

```yaml
type: custom:chart-explorer-card
title: Energy and status shares
chart_type: donut
default_range: today
entities:
  - entity: sensor.heat_pump_energy
    name: Heat pump
  - entity: sensor.hot_water_energy
    name: Hot water
  - entity: sensor.heat_pump_status
    name: Status
```

The numbers share one pie; each entity with states gets its own, named above it. Values in W and kW (or Wh and kWh) are compared in one unit, so a charger in kW and a heater in W get their true shares; each value above the chart keeps its own unit. For other units, `multiply` brings a value into line, such as `multiply: 1000` with `unit: W` for a sensor in kW. Each value in the row shows its share. Tap a slice to open the entity's details. Pies have no time axis, so dragging and zooming do nothing; the toolbar picks the window.

## Heatmaps

![Thirty days of outdoor temperature, one cell per hour](images/heatmap.png)

![A week of heat pump status, each hour in the colour of its main state](images/heatmap-states.png)

```yaml
type: custom:chart-explorer-card
title: Heat pump status by hour
chart_type: heatmap
default_range: 7d
entities:
  - entity: sensor.heat_pump_status
    name: Status
```

Hovering a cell shows that hour's value. For an entity with states it shows the state that held longest in that hour, followed by the minutes in each state, such as `Heating 40 min · Standby 20 min`. A state that lasts a few minutes, such as a short defrost, colours an hour only when nothing else lasted longer in it.

## Range behind a line

`show_range: true` on an entity shades the span between the lowest and highest value of each period behind its average line. Home Assistant keeps these per period in its statistics, so the band shows on windows drawn from statistics (5-minute, hourly or daily periods) and stops where raw history takes over. Meters and stacked areas have no band.

```yaml
type: custom:chart-explorer-card
title: Garden temperature, last 30 days
default_range: 30d
entities:
  - entity: sensor.demo_garden_temperature
    show_range: true
    fill_opacity: 0.25
```

## A crowded line as a band

A sensor that switches often has more readings than the chart has room for, and its line turns into a solid block over the others. `envelope: true` on the entity shades each stretch from its lowest to its highest reading and draws the average through it, on raw history as well as statistics. The value under the cursor and the CSV stay the recorded readings. `fill_opacity` sets the shade (0.18 if unset); lines with `curve: step` keep their plain line.

```yaml
type: custom:chart-explorer-card
title: Heat pump power
entities:
  - entity: sensor.demo_heat_pump_power
    envelope: true
```

## Reference lines, colours by value and markers

![A flow temperature line, red above a dashed 35 °C target line and blue below it, with its lowest and highest points marked with value and time, and the outdoor temperature as a smooth 3-hour average](images/line-marks.png)

```yaml
type: custom:chart-explorer-card
title: Flow temperature
default_range: 24h
reference_lines:
  - value: 35
    name: Target
entities:
  - entity: sensor.flow_temperature
    name: Flow
    color_thresholds:
      - value: 35
        color: "#e53935"
    show_extrema: true
  - entity: sensor.outdoor_temperature
    name: Outdoor, 3-hour average
    average_over: 3h
```

- `reference_lines` on the card draws flat lines at fixed values, under the entity lines, each with an optional name above its left end.
- `color_thresholds` on an entity colours its line by value: here red from 35 °C up, and the row's own colour below.
- `show_extrema: true` marks the lowest and highest point of the line in view with the value and the time. The markers move as you drag and zoom.
- `average_over: 3h` draws each point as the time-weighted average of the three hours before it.
- `scale: log` in a `y_axes` entry draws that scale as a logarithmic one, for values that span several powers of ten.

The visual editor sets all five: reference lines under Style, Reference lines; the colours and markers in the Line section of the entity's page, and the average in its Scale and data section; the scale type under Style, Scales. Details and limits for each are in [Options](options.md).

![An outdoor temperature line that turns from blue at the bottom through orange at 5 °C to red at 8 °C, each colour fading into the next instead of changing at a hard edge](images/line-blend.png)

`color_thresholds_blend` softens the edges between the colours. At 100, as here, the line fades from its own blue at the bottom of the chart to orange at 5 °C and on to red at 8 °C. Smaller numbers fade only the part of each band just below its threshold. The editor shows it as a slider under the colour thresholds.

```yaml
entities:
  - entity: sensor.outdoor_temperature
    name: Outdoor
    color: "#1e88e5"
    color_thresholds:
      - value: 5
        color: "#fb8c00"
      - value: 8
        color: "#e53935"
    color_thresholds_blend: 100
```

## Forecasts and other lists from attributes

![Measured solar power with the forecast as a dashed line and a shaded range from the low to the high estimate](images/forecast.png)

Some integrations keep a list in an attribute instead of in the recorded history. Solcast and Predbat keep the solar forecast in `detailedForecast`: half-hour slots, each with `period_start`, the estimate `pv_estimate` in kW, and a low and a high estimate, `pv_estimate10` and `pv_estimate90`. Such a list is drawn as it is now, including the times still to come, instead of the entity's recorded history.

**In the editor:** open the entity and set **Draw from** to the attribute. **Values to draw** then lists every number in the items. Switch on the ones to draw; each gets its own name, colour, line type (solid, dashed, dotted or none) and fill: none, down to zero, or up to another value. Filling one value up to another shades the range between them; with line type None only the shading shows.

![The Values to draw section: pv_estimate on with a dashed line, pv_estimate10 off, pv_estimate90 on with no line and a fill up to pv_estimate10](images/editor-values.png)

The same in YAML:

```yaml
type: custom:chart-explorer-card
title: Solar forecast
default_range: today
entities:
  - entity: sensor.solar_power
    name: Solar power
  - entity: sensor.pv_forecast_today
    attribute:
      name: detailedForecast
      values:
        - key: pv_estimate
          name: Forecast
          line_style: dashed
        - key: pv_estimate90
          name: Forecast 90%
          line_style: none
          fill: pv_estimate10
          show_in_header: false
```

| Key | What it is |
|---|---|
| `name` | The attribute that holds the list. |
| `time` | The key with each item's time, as ISO text or epoch seconds or milliseconds. Found automatically when it is `period_start`, `start`, `start_time`, `datetime`, `time`, `from` or `date`. |
| `values` | The numbers to draw, each a line of its own with `key` and optionally `name`, `color`, `line_style`, `curve` and `width` (both default to the entity's), `fill` (`zero`, or another key to shade the range up to it), `fill_opacity` (0 to 1) and `show_in_header`. Without `values`, the list's only number is drawn. |

Items can also be `[time, value]` pairs, and the attribute can be a map of times to values, such as Predbat's `results`. The editor offers both with a single value called `value`; in YAML, `values: [{ key: value }]`. The form from version 0.8.0 (`value`, `low` and `high`) still works.

- **Unit:** a list has no unit of its own. When the entity's unit is kWh (or Wh, MWh), the list is shown in kW (W, MW), because forecast slots hold power; otherwise set `unit` on the entity.
- **Scales:** values in W and kW (or Wh and kWh) share one scale, in the unit of the first entity that has one; the others are converted for drawing, and their values above the chart keep their own unit. A solar power sensor in W and a forecast in kW draw on one scale.
- **Values row:** each value shows its reading now, and at the cursor, before or after the present. Before the list's first item, and once its last period is over, a value shows `-`. The last period counts as long as the one before it, so an hourly price list keeps its 23:00 price until midnight. `show_in_header: false` keeps a value off the row, such as one used only for shading.
- **Updates:** the chart redraws when the attribute changes. No history is requested for these values.
- Lists are drawn in line, area and bar charts; pies and heatmaps leave them out.

### Areas without a line

![Solar power as a line and the forecast and its low estimate as see-through grey areas, in a dark theme](images/forecast-areas.png)

Line type None and a fill down to zero draw each value as a see-through area, with `fill_opacity` for an even fill instead of one that fades downwards:

```yaml
  - entity: sensor.pv_forecast_today
    color: "#9e9e9e"
    attribute:
      name: detailedForecast
      values:
        - key: pv_estimate
          name: Forecast
          line_style: none
          fill: zero
          fill_opacity: 0.35
        - key: pv_estimate10
          name: Forecast 10%
          color: "#bdbdbd"
          line_style: none
          fill: zero
          fill_opacity: 0.35
```

### History and forecast in one window

![A battery's stored energy: the actual level up to now, the planner's forecast after it, and the forecast made 8 hours earlier, shifted to line up](images/battery-forecast.png)

A span such as `-12h+60h` covers 12 hours of history and 48 hours of forecast. Here the actual level is the battery's recorded history, the forecast is a planner's map of times to numbers, and the third line is the forecast made 8 hours earlier: an entity whose state at each moment was the level expected 8 hours later, moved with `time_shift: -8h` so that it lines up with the actual level.

```yaml
type: custom:chart-explorer-card
title: Battery forecast
default_range: -12h+60h
entities:
  - entity: sensor.home_battery_stored_energy
    name: Actual
    curve: step
  - entity: planner.battery_stored_energy_forecast
    attribute:
      name: results
      values:
        - key: value
          name: Forecast
          line_style: dashed
  - entity: planner.battery_stored_energy_forecast_8h_ago
    name: 8 hours ago
    time_shift: -8h
```

`time_shift` moves an entity in time: `-8h` draws, at each moment, the value from 8 hours earlier, so the points move 8 hours later; `+30m` moves them 30 minutes earlier. The values row shows the value drawn at the present, and while you hover the one at the cursor; the CSV writes the shifted times.

### A single number from its history

![Today and the next two days of import rates from a planner's map, the low threshold drawn from its history up to now, and an energy total in the values row only](images/energy-rates.png)

An attribute that holds a single number, such as a planner's `threshold`, is drawn from its recorded history, with its current value in the values row. It takes the entity's unit unless `unit` sets one.

```yaml
type: custom:chart-explorer-card
title: Energy rates
default_range: today+72h
entities:
  - entity: planner.import_rate
    curve: step
    attribute:
      name: rates
      values: [{ key: value, name: Import rate }]
  - entity: planner.import_rate
    name: Low threshold
    attribute: threshold
    curve: step
    line_style: dashed
  - entity: sensor.energy_today
    name: Energy so far
    show_in_chart: false
```

Statistics do not cover attributes, and Home Assistant sends every attribute of the entity with each change, so an attribute's history comes from raw history and reaches back at most `raw_max_hours` (24 hours unless changed). Long attribute lists on the same entity make that history large; the card asks for it only for these rows. The last entity, with `show_in_chart: false`, shows its current value in the values row without a line or a scale.

## Entities with states

![Two entities with states drawn as coloured strips](images/timeline.png)

Entities whose states are words, such as `binary_sensor`, `switch`, `climate` or a sensor that reports `standby` or `hot_water`, draw as a strip under the chart in line, area and bar charts. Each part of the strip is coloured by its state, with the state written inside where it fits, and the entity's name above the strip. The strips share the time axis with the chart, so dragging, zooming and the cursor work across both. A card with only such entities shows just the strips.

The card tells numbers from states by the entity's attributes and its current state. A sensor that is unavailable or unknown when the card loads is judged by its recorded history instead.

### Bands

![A temperature line with the heating periods shaded behind it and the heat pump status as a strip underneath](images/card.png)

An entity can choose how it is drawn with `type`: `line`, `bar`, `timeline` or `band`. A band shades the chart behind the lines while the entity is on, for example heating on and off under a temperature line. `on_states` picks which states shade it; by default every state except off, idle, standby and the like.

```yaml
type: custom:chart-explorer-card
title: Heat pump
entities:
  - entity: sensor.flow_temperature
    name: Flow
  - entity: binary_sensor.heating
    name: Heating
    type: band
  - entity: sensor.heat_pump_status
    name: Status
    state_colors:
      standby: "#9e9e9e"
```

### State colours and names

A state keeps its colour in every window and on every device. `on` uses the entity's colour, and quiet states (off, idle, standby, closed, not_home and the like) are grey. States an entity lists as options take the palette colours in that order; any other state gets a palette colour picked from its name. Unavailable and unknown stretches are striped, so they never look like a grey state.

`state_colors` sets a colour for any state, unavailable and unknown included. In the editor, the entity page's State colours and names group has a colour picker and a name box for each state. It lists the entity's own list of states first (if it has one, in that order), then the states it is in now or was in during the last 30 days, A to Z, then Unavailable and Unknown. A state that has not happened in that time can be added by typing its name as Home Assistant records it.

A `*` in a `state_colors` key stands for any text, so one line colours a family of states, such as a sensor whose state carries a temperature:

```yaml
state_colors:
  "Heat*": "#e53935"
  "Heat Eco*": "#3987e5"
  "*idle*": "#9e9e9e"
```

A key written exactly as the state wins. Otherwise the key that fits with the most characters besides `*` wins, so `Heat Eco*` beats `Heat*` in any order; between two of the same length, the one written first. The keys are compared with the state as Home Assistant records it, which can differ from the name it shows (a thermostat records `heat` and shows Heat). They ignore capitals, so `heat*` also fits `Heat 21.5°`, and `standby` colours `Standby`. Unavailable and unknown take only their own key, so `"*"` leaves them striped. Write a key with `*` in quotes: YAML reads a bare `*` at the start as something else. In the editor, states that differ only in a number share one row, such as `Heat *°`, and the colour picked there is saved under that key; a sensor that reports only numbers gets one row, Any other state, for `*`. A state with a colour or a name of its own keeps its own row, and any other key or state can be typed in the box for adding a state. A row for a key has a colour picker and no name box; `state_names` still takes exact states only.

`state_names` shows a state under a name of your own on this card, such as `defrost: Defrosting` for a state that Home Assistant shows as it is recorded. The card uses that name wherever it shows the state: in the strip, the tooltip, the values row, the totals, the legend, and the pie and heatmap exports. The CSV of a line, bar or timeline chart keeps the state as recorded. An empty name box keeps Home Assistant's name.
