import React, { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { client, useConfig, useElementData } from "@sigmacomputing/plugin";

// ---------------------------------------------------------------------------
// 1. Configuration panel shown to the user editing the workbook.
//    - "source": which Sigma data element (table) feeds this plugin
//    - "category": one or more columns to nest the treemap by
//      (first = outermost group, e.g. Region -> Product -> SKU)
//    - "value": the numeric column that sizes each rectangle
// ---------------------------------------------------------------------------
client.config.configureEditorPanel([
  { name: "source", type: "element" },
  {
    name: "category",
    type: "column",
    source: "source",
    allowMultiple: true,
  },
  { name: "value", type: "column", source: "source", allowMultiple: false },
]);

const color = d3.scaleOrdinal(d3.schemeTableau10);
const numberFormat = d3.format(",.2~f");

// Turn Sigma's column-oriented data ({ colId: [v0, v1, v2, ...] }) into
// row-oriented objects, which are much easier to group/nest.
function toRows(sigmaData, columnIds) {
  if (!sigmaData || columnIds.length === 0) return [];
  const length = sigmaData[columnIds[0]]?.length ?? 0;
  const rows = [];
  for (let i = 0; i < length; i++) {
    const row = {};
    for (const colId of columnIds) row[colId] = sigmaData[colId][i];
    rows.push(row);
  }
  return rows;
}

// Recursively nest rows by each category column, summing the value column
// at the leaves. Produces a plain object tree that d3.hierarchy can consume.
function buildHierarchy(rows, categoryCols, valueCol) {
  function nestLevel(data, level) {
    if (level >= categoryCols.length) return null;
    const colId = categoryCols[level];
    const groups = d3.groups(data, (d) => d[colId] ?? "(blank)");
    return groups.map(([key, groupRows]) => {
      const children = nestLevel(groupRows, level + 1);
      if (children) {
        return { name: String(key), children };
      }
      const value = d3.sum(groupRows, (d) => +d[valueCol] || 0);
      return { name: String(key), value };
    });
  }
  return { name: "root", children: nestLevel(rows, 0) ?? [] };
}

export default function App() {
  const config = useConfig();
  const sigmaData = useElementData(config.source);

  const containerRef = useRef(null);
  const [size, setSize] = useState({ width: 600, height: 400 });
  const [hovered, setHovered] = useState(null);

  // Keep the SVG sized to whatever space Sigma gives the plugin element.
  useEffect(() => {
    if (!containerRef.current) return;
    const el = containerRef.current;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const categoryCols = config.category ?? [];
  const valueCol = config.value;

  const root = useMemo(() => {
    if (!sigmaData || !valueCol || categoryCols.length === 0) return null;
    const rows = toRows(sigmaData, [...categoryCols, valueCol]);
    if (rows.length === 0) return null;

    const data = buildHierarchy(rows, categoryCols, valueCol);
    const hierarchy = d3
      .hierarchy(data)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    d3
      .treemap()
      .size([size.width, size.height])
      .paddingOuter(4)
      .paddingInner(2)
      .round(true)(hierarchy);

    return hierarchy;
  }, [sigmaData, categoryCols, valueCol, size.width, size.height]);

  // --- Empty / not-yet-configured states -----------------------------------
  if (!config.source) {
    return (
      <Placeholder text="Select a data source in the plugin's editor panel." />
    );
  }
  if (categoryCols.length === 0 || !valueCol) {
    return (
      <Placeholder text="Choose at least one Category column and a Value column." />
    );
  }
  if (!root) {
    return <Placeholder text="No data to display." />;
  }

  const leaves = root.leaves();

  return (
    <div
      ref={containerRef}
      style={{ position: "relative", width: "100%", height: "100%" }}
    >
      <svg width={size.width} height={size.height}>
        {leaves.map((d, i) => {
          const w = Math.max(0, d.x1 - d.x0);
          const h = Math.max(0, d.y1 - d.y0);
          // Color by the top-level ancestor so nested groups share a hue.
          const topAncestor = d.ancestors().find((a) => a.depth === 1) ?? d;
          const fill = color(topAncestor.data.name);
          const isHovered = hovered === d;

          return (
            <g
              key={i}
              transform={`translate(${d.x0},${d.y0})`}
              onMouseEnter={() => setHovered(d)}
              onMouseLeave={() => setHovered(null)}
            >
              <rect
                width={w}
                height={h}
                fill={fill}
                stroke="#fff"
                strokeWidth={1}
                opacity={isHovered ? 0.85 : 1}
              />
              {w > 40 && h > 20 && (
                <text
                  x={6}
                  y={18}
                  fontSize={12}
                  fill="#fff"
                  style={{ pointerEvents: "none" }}
                >
                  {d.data.name}
                </text>
              )}
              {w > 40 && h > 36 && (
                <text
                  x={6}
                  y={34}
                  fontSize={11}
                  fill="#ffffffcc"
                  style={{ pointerEvents: "none" }}
                >
                  {numberFormat(d.value)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div
          style={{
            position: "absolute",
            pointerEvents: "none",
            left: Math.min(hovered.x0 + 8, size.width - 180),
            top: Math.max(hovered.y0 - 36, 4),
            background: "rgba(0,0,0,0.85)",
            color: "#fff",
            padding: "6px 10px",
            borderRadius: 4,
            fontSize: 12,
            whiteSpace: "nowrap",
            zIndex: 10,
          }}
        >
          {hovered
            .ancestors()
            .reverse()
            .slice(1)
            .map((a) => a.data.name)
            .join(" \u203a ")}
          <br />
          <strong>{numberFormat(hovered.value)}</strong>
        </div>
      )}
    </div>
  );
}

function Placeholder({ text }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#888",
        fontSize: 13,
        textAlign: "center",
        padding: 16,
        boxSizing: "border-box",
      }}
    >
      {text}
    </div>
  );
}
