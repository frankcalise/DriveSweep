import { useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  StyleSheet,
} from 'react-native'
import Svg, { Rect, G, Text as SvgText } from 'react-native-svg'

import type { CatalogEntry } from '../catalog'
import { squarify } from '../treemap'
import { color, tierColor, formatGiB } from './theme'

interface Props {
  entries: CatalogEntry[]
  selectedId: string | null
  onSelect: (id: string) => void
  /** Live measurement when this machine has been scanned, else the snapshot. */
  sizeFor: (entry: CatalogEntry) => { gib: number; isLive: boolean }
  /**
   * Size to lay out in, computed by the parent.
   *
   * Deliberately NOT derived from this view's own `onLayout`. That made the
   * treemap wait for a native layout round trip before it could re-squarify:
   * measured at 34-58ms from a seam drag to the SVG reflecting it, against a
   * ~6ms render. The seam moved, then the cells caught up two or three frames
   * later. The parent already knows body width, seam width and panel width, so
   * it can compute this synchronously and the layout lands in one pass.
   */
  width: number
  height: number
}

/** How long the size must hold still before labels are drawn again. */
const SETTLE_MS = 120

/** Below this, a cell is too small for any text without clipping. */
const MIN_LABEL_W = 64
const MIN_LABEL_H = 30

export function Treemap({
  entries,
  selectedId,
  onSelect,
  sizeFor,
  width,
  height,
}: Props) {
  const size = { w: width, h: height }

  /**
   * Labels are skipped while the treemap is being resized.
   *
   * They are the single most expensive thing drawn: measured at 10.7ms of a
   * 23ms resize frame, more than the 32 rects and the panel put together,
   * because each one is a text node that has to be shaped and laid out. They
   * are also illegible mid-drag, sliding and re-truncating every frame.
   *
   * Keyed on size rather than on a drag flag so it covers window resizing too,
   * which is not a drag at all and showed the same stutter.
   */
  const [settled, setSettled] = useState(true)
  useEffect(() => {
    setSettled((prev) => (prev ? false : prev))
    const id = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(id)
  }, [width, height])

  const cells = useMemo(() => {
    const input = entries
      .map((e) => ({ datum: e, value: sizeFor(e).gib }))
      .filter((c) => c.value > 0)
    return squarify(input, { x: 0, y: 0, w: size.w, h: size.h })
  }, [entries, sizeFor, size.w, size.h])

  return (
    <View style={styles.container}>
      {size.w > 0 && size.h > 0 && (
        <Svg width={size.w} height={size.h}>
          {cells.map(({ datum, x, y, w, h }) => {
            const selected = datum.id === selectedId
            const showLabel = w >= MIN_LABEL_W && h >= MIN_LABEL_H
            // Leave a hairline gutter so adjacent cells read as separate.
            const inset = 1

            return (
              <G key={datum.id}>
                <Rect
                  x={x + inset}
                  y={y + inset}
                  width={Math.max(0, w - inset * 2)}
                  height={Math.max(0, h - inset * 2)}
                  rx={3}
                  fill={tierColor[datum.tier]}
                  fillOpacity={selected ? 1 : 0.82}
                  stroke={selected ? color.text : 'transparent'}
                  strokeWidth={selected ? 2 : 0}
                />
                {/* react-native-svg inspects child element types, so these
                    stay direct siblings of <G> rather than a fragment. */}
                {showLabel && settled && (
                  <SvgText
                    x={x + 9}
                    y={y + 19}
                    fill="#0B0D11"
                    fontSize={11}
                    fontWeight="600"
                  >
                    {truncate(datum.label, w)}
                  </SvgText>
                )}
                {showLabel && settled && (
                  <SvgText
                    x={x + 9}
                    y={y + 33}
                    fill="#0B0D11"
                    fontSize={11}
                    opacity={0.75}
                  >
                    {formatGiB(sizeFor(datum).gib)}
                  </SvgText>
                )}
              </G>
            )
          })}
        </Svg>
      )}

      {/* Hit-testing lives here, not on the SVG nodes and not in one responder
          over the whole treemap. react-native-svg's `onPress` delivers only the
          FIRST press on macOS. A single responder reading `locationX/Y` fails
          the same way: from the second click on, the touch target is the SVG
          shape under the pointer, so the point is relative to that cell and
          selects whatever sits top-left. These also make each cell accessible. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {cells.map(({ datum, x, y, w, h }) => (
          <Pressable
            key={datum.id}
            onPress={() => onSelect(datum.id)}
            accessibilityRole="button"
            accessibilityLabel={`${datum.label}, ${formatGiB(
              sizeFor(datum).gib,
            )}, ${datum.tier}`}
            style={{ position: 'absolute', left: x, top: y, width: w, height: h }}
          />
        ))}
      </View>

      {cells.length === 0 && size.w > 0 && (
        <Text style={styles.empty}>No measured entries to display.</Text>
      )}
    </View>
  )
}

/** SVG text does not wrap or ellipsize, so clip to what the cell can hold. */
function truncate(label: string, width: number): string {
  const max = Math.floor((width - 18) / 6)
  return label.length <= max ? label : `${label.slice(0, Math.max(1, max - 1))}…`
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.bg },
  empty: { color: color.textMuted, padding: 16 },
})
