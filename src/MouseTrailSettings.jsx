import {
  DEFAULT_TRAIL, LENGTH_RANGE, SPEED_RANGE, TRAIL_COLORS, TRAIL_EFFECTS,
  saveTrailSettings, useTrailSettings
} from './trailSettings'

function MouseTrailSettings() {
  const trail = useTrailSettings()
  const isOn = trail.effect !== 'off'

  const slider = (label, name, range) => (
    <label>
      <span className="trail-slider-label">
        {label}
        <span>{trail[name]}</span>
      </span>
      <input
        type="range"
        min={range.min}
        max={range.max}
        value={trail[name]}
        onChange={event => saveTrailSettings({ [name]: Number(event.target.value) })}
      />
    </label>
  )

  return (
    <div className="settings-box">
      <h3>Mouse trail</h3>
      <p>
        Choose an effect, then move your mouse to try it. On a phone, tap the screen:
        you see a small burst where you tap, except on the Sales page. Saved on this
        device only. It does not show when animations are turned off on your device.
      </p>

      <div className="theme-options" role="group" aria-label="Trail effect">
        {TRAIL_EFFECTS.map(item => (
          <button
            key={item.value}
            type="button"
            aria-pressed={trail.effect === item.value}
            onClick={() => saveTrailSettings({ effect: item.value })}
          >
            {item.label}
          </button>
        ))}
      </div>

      {isOn && trail.effect !== 'rainbow' && (
        <>
          <h4>Colour</h4>
          <div className="theme-options" role="group" aria-label="Trail colour">
            {Object.entries(TRAIL_COLORS).map(([value, color]) => (
              <button
                key={value}
                type="button"
                aria-pressed={trail.color === value}
                onClick={() => saveTrailSettings({ color: value })}
              >
                <span className="trail-swatch" style={{ background: `rgb(${color.main})` }} />
                {color.label}
              </button>
            ))}
          </div>
        </>
      )}

      {isOn && (
        <div className="trail-sliders">
          {slider(
            ['rings', 'spotlight'].includes(trail.effect) ? 'Size' : 'Length',
            'length',
            LENGTH_RANGE
          )}
          {trail.effect !== 'spotlight' && slider(
            trail.effect === 'rainbow' ? 'Colour change speed' : 'Speed',
            'speed',
            SPEED_RANGE
          )}
        </div>
      )}

      <button type="button" className="trail-reset" onClick={() => saveTrailSettings(DEFAULT_TRAIL)}>
        Reset mouse trail
      </button>
    </div>
  )
}

export default MouseTrailSettings
