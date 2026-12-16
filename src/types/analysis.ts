/**
 * Core type definitions for the hand-motion input analyzer.
 *
 * All image/screen coordinates are normalized to the [0..1] range on the
 * estimated screen plane (0,0 = top-left, 1,1 = bottom-right).
 *
 * This module is intentionally dependency-free so it can be consumed by the
 * pure analysis pipeline, the React Native UI and the Jest unit tests alike.
 */

/** Supported input modes the analyzer can reason about. */
export type InputMode = 'PIN_4' | 'PIN_6' | 'PATTERN_3X3';

/**
 * Describes the viewpoint / calibration assumptions for a given recording.
 * These values let the pipeline compensate for a rear / tilted camera view.
 */
export interface ViewpointConfig {
  /** Mirror the horizontal axis (e.g. a selfie-style or reflected view). */
  mirrorHorizontal: boolean;
  /** Estimated tilt of the device plane relative to the camera, in degrees. */
  tiltAngleDeg: number;
  /** How strongly occlusion should flatten/soften the zone distribution (0..1). */
  occlusionWeight: number;
  /** Minimum confidence a touch candidate must reach to be kept (0..1). */
  minTouchConfidence: number;
  /** How many ranked candidates to keep (e.g. 5, 10, 20). */
  topK: number;
}

/** A 2D point in normalized screen-plane coordinates (0..1). */
export interface Point2D {
  x: number;
  y: number;
}

/**
 * A single frame of hand-tracking output. These samples are the input to the
 * pipeline and can be produced by a synthetic generator or by an external
 * open-source hand tracker through the adapter interface.
 */
export interface HandFrameSample {
  frameIndex: number;
  timestampMs: number;
  wrist: Point2D;
  indexTip: Point2D;
  middleTip: Point2D;
  thumbTip: Point2D;
  palmCenter: Point2D;
  /** Proxy for depth toward the screen (higher = closer / pressing). */
  zDepthProxy: number;
  /** How occluded the hand is in this frame (0 = clear, 1 = fully occluded). */
  occlusionScore: number;
}

/** Derived per-frame kinematics for the tracked pointer (index fingertip). */
export interface KinematicsSample {
  timestampMs: number;
  pos: Point2D;
  vx: number;
  vy: number;
  speed: number;
  accel: number;
  /** Instantaneous heading in degrees (0..360). */
  headingDeg: number;
  /** Absolute turn angle relative to the previous heading (0..180). */
  turnAngleDeg: number;
  zDepthProxy: number;
}

/** Weight assigned to a single key/node for a touch candidate. */
export interface ZoneWeight {
  key: string;
  /** Normalized weight within the candidate's distribution (0..1). */
  weight: number;
  /** Geometric distance from the touch position to this key center. */
  distance: number;
}

/** Signals that contributed to a touch candidate being detected. */
export type TouchTrigger =
  | 'SPEED_MINIMUM'
  | 'DIRECTION_REVERSAL'
  | 'Z_APPROACH'
  | 'STABILIZATION';

/** A detected candidate touch (press) event. */
export interface TouchCandidateEvent {
  id: string;
  startTimeMs: number;
  endTimeMs: number;
  peakTimeMs: number;
  position: Point2D;
  /** Confidence that this is a genuine touch (0..1). */
  confidence: number;
  triggers: TouchTrigger[];
  zoneWeights: ZoneWeight[];
}

/** A ranked candidate numeric sequence (PIN). */
export interface SequenceCandidate {
  sequence: string;
  /** Normalized probability across the returned candidate list (0..1). */
  probability: number;
  rawScore: number;
  breakdown: {
    zoneScore: number;
    timingScore: number;
    motionConsistencyScore: number;
    calibrationAdjustment: number;
  };
  explanation: string;
}

/** A ranked candidate 3x3 unlock pattern. */
export interface PatternCandidate {
  /** Full visited node path (1..9), including inferred intermediates. */
  nodes: number[];
  /** Human-readable path, e.g. "1-2-3-6-9". */
  patternString: string;
  /** Normalized probability across the returned candidate list (0..1). */
  probability: number;
  rawScore: number;
  /** Nodes auto-inserted because the straight line crossed them. */
  inferredIntermediates: number[];
  explanation: string;
}

/** Per-touch diagnostic detail about estimation uncertainty. */
export interface TouchDiagnostic {
  /** 1-based step number in the recovered sequence/pattern. */
  step: number;
  touchId: string;
  topKey: string;
  /** Normalized Shannon entropy of the zone distribution (0 = certain). */
  zoneEntropy: number;
  /** Weight margin between the best and second-best zone (0..1). */
  topZoneMargin: number;
  /** Mean occlusion of the frames spanning this touch (0..1). */
  occlusionRisk: number;
  /** Combined uncertainty score for ranking the weakest step (0..1). */
  uncertainty: number;
}

/** Recording-level diagnostics highlighting the least reliable steps. */
export interface ReportDiagnostics {
  perTouch: TouchDiagnostic[];
  /** 1-based step with the highest uncertainty, or -1 if there are no touches. */
  worstStep: number;
  meanZoneEntropy: number;
  meanOcclusionRisk: number;
  notes: string[];
}

/** The complete analysis result for a single recording. */
export interface AnalysisReport {
  mode: InputMode;
  durationMs: number;
  kinematics: KinematicsSample[];
  touches: TouchCandidateEvent[];
  sequenceCandidates: SequenceCandidate[];
  patternCandidates: PatternCandidate[];
  warnings: string[];
  diagnostics: ReportDiagnostics;
}
