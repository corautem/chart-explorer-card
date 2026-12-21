# Using the card

![The card with its toolbar, the values row and the chart](images/card.png)

## Toolbar

One row, at the top or bottom of the card (`toolbar_position`).

| Control | What it does |
|---|---|
| ‹ › | Moves the window by its own length. Calendar windows move by calendar period (This month goes back to the whole of last month); rolling, custom and zoomed windows move by their exact duration. Stepping forward onto the present makes a rolling window live again. |
| Now | A window of the same length ending now, or the current period for a calendar preset. |
| Reset | The window the card opens with (`default_range`), after any zoom, step or pick. Greyed out while the card already shows it. A card too narrow to fit it beside the whole dates leaves it out. |
| Range label | The window shown, for example `Mon 26 Oct 00:00 - Sun 1 Nov 23:59`. Click it to type a custom range. |
| Presets | A menu. At its top, the quick ranges 1h 6h 12h 24h 7d 30d 1y: rolling windows ending now (set them with `quick_ranges`). Below them the menu entries, by default Today, Yesterday, Tomorrow, This week, Last week, This month, Last month, This year and Last year (set them with `presets`; lengths show as "Past 6 days"). Custom… at the end opens From and To date-and-time fields. The button shows the window picked, such as "Past 24 hours" or "Today". |
| Download | CSV of what is shown, or a PNG image. |

![The Presets menu open: quick ranges at the top, then Today, Yesterday and the other entries, and Custom at the end](images/presets-menu.png)

With `toolbar_position: bottom` the toolbar sits under the chart and the menu opens upwards. Here with the dates and names turned off, in a dark theme:

![A dark card with one filled temperature line, the value above it without a name, and the toolbar at the bottom](images/toolbar-bottom.png)

On a narrow card the toolbar stays on one row: first the range label goes onto two lines, then the menu button names the window briefly (24h instead of Past 24 hours), then the label is cut short. With the range label turned off, its space stays empty. The menu stays inside the card: the quick ranges stay at its top and the entries scroll.

![The card at phone width: the dates on two lines and the menu button reading 24h](images/phone.png)

Weeks start on the day set in your Home Assistant profile (**First day of the week**). With "Auto", the card follows the browser's language settings.

### Windows across the past and the future

A span starts at some time and runs for a length, so one window can hold the recorded history up to now and a forecast after it:

| Span | Window | In the menu |
|---|---|---|
| `-12h+60h` | from 12 hours ago, 60 hours long (to 48 hours ahead) | 12 hours ago to 2 days ahead |
| `-36h+48h` | from 36 hours ago to 12 hours ahead | 36 hours ago to 12 hours ahead |
| `today+48h` | today and tomorrow, from midnight | Today for 2 days |
| `today+72h` | today and the next two days | Today for 3 days |

Spans work in `default_range`, `quick_ranges` and `presets`; in the editor, type one into the box under either list. A span that starts some time ago slides with the clock, and one that starts with `today` moves on at midnight. A span from midnight that lasts whole days ends at midnight, also across a clock change. History is drawn up to now, lists from attributes (forecasts) over the whole window, and the now line where it falls. The arrows step by the window's length; for a span from midnight that lasts whole days they step by calendar days, so each window still starts at midnight. Now returns to the span.

## Values above the chart

Each entity shows its value in its line's colour, made darker or lighter where the plain colour would be hard to read, with its name underneath (or above, left or right of it, with `value_position`). An entity with states shows the state as Home Assistant writes it, such as "Standby", in that state's colour.

- Tap a value to open the entity's details (more-info).
- Rest the mouse on a value, or move keyboard focus to it, to pick out its line: the others dim and a track marks the value. On a touch screen a long tap does, and a second long tap undoes it. `line_focus: false` turns it off.
- Tap a name to fade the line, bars or strip (drawn at `faded_opacity`, 10 % by default) and strike the name through. Tap again to bring it back. Faded entities are left out of the CSV, and out of a pie.
- While you hover over or tap the chart, the values change to the readings at that moment, and a vertical line shows the time on the axis. With the floating tooltip on (`tooltip: true`), the tooltip shows the readings of the lines drawn at that moment and the values row keeps the current ones:

  ![A dark card with three temperature lines, a box beside the cursor listing each value at that moment, and the current values under the chart](images/tooltip.png)

- In a bar chart a meter shows the total of the bars on screen; while you hover, the bar under the cursor. In a pie, each value shows its share. Over a heatmap, the value is that of the hour under the cursor. On the day the clocks go back, the repeated hour is one cell coloured by the average of its two hours; for a meter the value gives the total of both hours and says "2 hours". On the day the clocks go forward, the skipped hour has no cell and no reading.
- `show_names: false` (or `show_name: false` on one entity) shows the values without names; hovering a value then shows whose it is. Without its name, an entity cannot be faded by tapping.
- `show_in_chart: false` keeps an entity in the values row only, with its current value, also while you hover: nothing is drawn or loaded for it, and its unit adds no scale. It suits totals in kWh beside power lines in kW.

## Moving and zooming

- Drag sideways to move the time window earlier or later. The chart follows as you drag, and data for parts not loaded yet is fetched while you drag. The card loads half a window extra on each side, so short drags need no new request.
- Pinch on a touch screen, or hold Ctrl and use the mouse wheel (a trackpad pinch does the same), to zoom around your fingers or the pointer. The chart redraws as you zoom. Plain scrolling still scrolls the page.
- Hold Shift and drag to select a part to zoom into. With `drag_action: zoom`, a plain drag selects instead of moving.
- Double-click or double-tap to go back to the window picked in the toolbar. The reset button goes back to the window the card opens with.
- On touch screens a vertical swipe still scrolls the dashboard.
- Pies have no time axis, so dragging and zooming do nothing there; the toolbar picks their window.

## Dates, times and numbers

The card follows the settings in your Home Assistant profile:

- **Language:** the date style and the names of months and weekdays.
- **Time format:** a 12- or 24-hour clock, set directly or following the language or the device.
- **Number format:** the decimal mark and the thousands separator.
- **First day of the week:** where weeks start, for This week, Last week and weekly bars.

Times are shown in the device's own time zone, so someone in New York sees New York times wherever Home Assistant runs. The card writes month names, so the profile's separate date format setting does not apply, and it does not use the profile's option to show the server's time zone.

When Home Assistant runs in another time zone than the device, day and week bars are built in the card from hourly statistics, so each day starts at the device's midnight. Home Assistant's hourly statistics start on the hour in UTC, so in a zone whose offset from UTC is not a whole number of hours, such as India's, these day bars start up to half an hour before the device's midnight. Month, quarter and year bars still use Home Assistant's monthly statistics, which it builds in its own zone, so each month starts at midnight in Home Assistant's zone and holds the hours between those midnights.

| Profile | Toolbar | Time axis | Numbers |
|---|---|---|---|
| English (US) | Tue, Oct 27 8:05 PM | Tue 27, 6:00 AM | 1,234.5 |
| English (UK) | Tue 27 Oct 20:05 | Tue 27, 06:00 | 1,234.5 |
| German | Di., 27. Okt. 20:05 | Di., 27., 06:00 | 1.234,5 |

The CSV always writes times as `YYYY-MM-DD HH:mm:ss` on a 24-hour clock, so spreadsheets read them the same everywhere; `csv_separator` and `csv_decimal` set its separator and decimal mark.

## Loading

A thin bar runs along the top of the chart while data loads, and the old lines stay visible but dimmed. After 3 seconds the chart also says "Loading…". If loading fails, a message with a Retry button appears.

## Debug report

When a chart loads the wrong data or none at all, a debug report shows what the card asked Home Assistant for and what came back. Open the card's editor, go to the Data tab and press **Copy debug report** beside the version line. The report appears in a text box first, so you can read it, then **Copy** puts it on the clipboard for a bug report.

The report holds:

- the card's version, the Home Assistant version, and the browser's name, major version and operating system family;
- the device's time zone and Home Assistant's, each as its offsets from UTC in January and July, such as `UTC+00:00 in January, UTC+01:00 in July`; the zone's name, which carries a city, is left out;
- the seasonal effects: whether they are on in this browser, whether the device is set to reduce motion, and what they last did on the page, such as waiting for another card or playing;
- the card configuration, with entity IDs, names, titles and other free text replaced; option values such as chart types, colours, time ranges and units stay as they are;
- for each load since the page opened: the `data_source`, the resolution, the window's length in hours, how many requests went to Home Assistant and of which kind, the time taken, and for each entity the number of rows, its unit, device class and state class;
- errors, with names and IDs replaced in the same way and every number shown as `#`, since a number in an error can be a reading or a network address.

It leaves out the entities' readings, and every entity ID, name, title, attribute name and state name, any web address, the names of the time zones, the full browser identification string and the device model. Entity IDs become their domain and a number, such as `sensor.e1`, and the same entity keeps the same number throughout the report. Other text becomes `text1`, `text2` and so on.

The card keeps the last 300 events in the browser's memory only. Nothing is sent anywhere, and reloading the page clears them.
