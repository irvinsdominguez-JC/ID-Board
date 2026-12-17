import {
  BaseEdge,
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  getBezierPath,
  Position,
  useInternalNode,
} from '@xyflow/react';

export interface LabeledBranchEdgeData extends Record<string, unknown> {
  labelText?: string;
}

export type LabeledBranchFlowEdge = Edge<LabeledBranchEdgeData, 'labeledBranch'>;

interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FloatingEndpoints {
  sourceX: number;
  sourceY: number;
  sourcePosition: Position;
  targetX: number;
  targetY: number;
  targetPosition: Position;
}

const CORNER_INSET = 10;
const EDGE_PADDING = 24;

function clamp(val: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2;
  return Math.max(min, Math.min(max, val));
}

function computeFloatingEndpoints(source: RectBox, target: RectBox): FloatingEndpoints {
  const sLeft = source.x;
  const sRight = source.x + source.width;
  const sTop = source.y;
  const sBottom = source.y + source.height;
  const sCx = source.x + source.width / 2;
  const sCy = source.y + source.height / 2;

  const tLeft = target.x;
  const tRight = target.x + target.width;
  const tTop = target.y;
  const tBottom = target.y + target.height;
  const tCx = target.x + target.width / 2;
  const tCy = target.y + target.height / 2;

  const gapRight = tLeft - sRight;
  const gapLeft = sLeft - tRight;
  const gapBelow = tTop - sBottom;
  const gapAbove = sTop - tBottom;

  const hasHorizGap = gapLeft > 0 || gapRight > 0;
  const hasVertGap = gapBelow > 0 || gapAbove > 0;

  // Case 1: Separated on both axes (diagonals, e.g. bottom-left -> top-right)
  if (hasHorizGap && hasVertGap) {
    const isLeft = gapLeft > 0;
    const isBelow = gapBelow > 0;
    const horizGap = isLeft ? gapLeft : gapRight;
    const vertGap = isBelow ? gapBelow : gapAbove;

    if (vertGap >= horizGap * 0.65) {
      return {
        sourceX: isLeft ? sLeft + CORNER_INSET : sRight - CORNER_INSET,
        sourceY: isBelow ? sBottom : sTop,
        sourcePosition: isBelow ? Position.Bottom : Position.Top,
        targetX: isLeft ? tRight - CORNER_INSET : tLeft + CORNER_INSET,
        targetY: isBelow ? tTop : tBottom,
        targetPosition: isBelow ? Position.Top : Position.Bottom,
      };
    }

    return {
      sourceX: isLeft ? sLeft : sRight,
      sourceY: isBelow ? sBottom - CORNER_INSET : sTop + CORNER_INSET,
      sourcePosition: isLeft ? Position.Left : Position.Right,
      targetX: isLeft ? tRight : tLeft,
      targetY: isBelow ? tTop + CORNER_INSET : tBottom - CORNER_INSET,
      targetPosition: isLeft ? Position.Right : Position.Left,
    };
  }

  // Case 2: Separated horizontally (side-by-side)
  if (hasHorizGap) {
    const isLeft = gapLeft > 0;
    const overlapTop = Math.max(sTop, tTop);
    const overlapBottom = Math.min(sBottom, tBottom);
    const midY = (overlapTop + overlapBottom) / 2;

    return {
      sourceX: isLeft ? sLeft : sRight,
      sourceY: clamp(midY, sTop + EDGE_PADDING, sBottom - EDGE_PADDING),
      sourcePosition: isLeft ? Position.Left : Position.Right,
      targetX: isLeft ? tRight : tLeft,
      targetY: clamp(midY, tTop + EDGE_PADDING, tBottom - EDGE_PADDING),
      targetPosition: isLeft ? Position.Right : Position.Left,
    };
  }

  // Case 3: Separated vertically (stacked above/below)
  if (hasVertGap) {
    const isBelow = gapBelow > 0;
    const overlapLeft = Math.max(sLeft, tLeft);
    const overlapRight = Math.min(sRight, tRight);
    const midX = (overlapLeft + overlapRight) / 2;

    return {
      sourceX: clamp(midX, sLeft + EDGE_PADDING, sRight - EDGE_PADDING),
      sourceY: isBelow ? sBottom : sTop,
      sourcePosition: isBelow ? Position.Bottom : Position.Top,
      targetX: clamp(midX, tLeft + EDGE_PADDING, tRight - EDGE_PADDING),
      targetY: isBelow ? tTop : tBottom,
      targetPosition: isBelow ? Position.Top : Position.Bottom,
    };
  }

  // Case 4: Cards overlap
  const dx = tCx - sCx;
  const dy = tCy - sCy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const isLeft = dx < 0;
    return {
      sourceX: isLeft ? sLeft : sRight,
      sourceY: sCy,
      sourcePosition: isLeft ? Position.Left : Position.Right,
      targetX: isLeft ? tRight : tLeft,
      targetY: tCy,
      targetPosition: isLeft ? Position.Right : Position.Left,
    };
  }

  const isBelow = dy >= 0;
  return {
    sourceX: sCx,
    sourceY: isBelow ? sBottom : sTop,
    sourcePosition: isBelow ? Position.Bottom : Position.Top,
    targetX: tCx,
    targetY: isBelow ? tTop : tBottom,
    targetPosition: isBelow ? Position.Top : Position.Bottom,
  };
}

export function LabeledBranchEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  data,
}: EdgeProps<LabeledBranchFlowEdge>) {
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);

  let sx = sourceX;
  let sy = sourceY;
  let sPos = sourcePosition;
  let tx = targetX;
  let ty = targetY;
  let tPos = targetPosition;

  const sw = sourceNode?.measured?.width ?? 0;
  const sh = sourceNode?.measured?.height ?? 0;
  const tw = targetNode?.measured?.width ?? 0;
  const th = targetNode?.measured?.height ?? 0;

  if (sourceNode && targetNode && sw > 0 && sh > 0 && tw > 0 && th > 0) {
    const endpoints = computeFloatingEndpoints(
      {
        x: sourceNode.internals.positionAbsolute.x,
        y: sourceNode.internals.positionAbsolute.y,
        width: sw,
        height: sh,
      },
      {
        x: targetNode.internals.positionAbsolute.x,
        y: targetNode.internals.positionAbsolute.y,
        width: tw,
        height: th,
      }
    );
    sx = endpoints.sourceX;
    sy = endpoints.sourceY;
    sPos = endpoints.sourcePosition;
    tx = endpoints.targetX;
    ty = endpoints.targetY;
    tPos = endpoints.targetPosition;
  }

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX: sx,
    sourceY: sy,
    sourcePosition: sPos,
    targetX: tx,
    targetY: ty,
    targetPosition: tPos,
  });

  const labelText = typeof data?.labelText === 'string' ? data.labelText.trim() : '';

  return (
    <>
      <BaseEdge id={id} path={edgePath} markerEnd={markerEnd} style={style} />
      {labelText.length > 0 && (
        <EdgeLabelRenderer>
          <div
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            className="nodrag nopan pointer-events-none absolute z-10 select-none rounded border border-slate-700/70 bg-[#0F131C]/92 px-1.5 py-0.5 font-mono text-[11px] leading-snug text-slate-400 whitespace-nowrap shadow-md"
          >
            {labelText}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
