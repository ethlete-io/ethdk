import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { writeChangedDesignFile } from '../design-file';
import { productCacheDirOf } from '../product';
import { CheckRenderFindings } from '../render-check';
import { liveVariantsOf, runningRoundOf, Sketch, variantContentHashOf } from './sketch';

type SketchCheck = { productDir: string; sketch: Sketch };

type RecordedFindings = { revision: string; findings: CheckRenderFindings | null };

const fileOf = ({ productDir, sketch }: SketchCheck) =>
  resolve(productCacheDirOf(productDir), 'check-findings', `${encodeURIComponent(sketch.target)}.json`);

export const checkRevisionOf = (sketch: Sketch) =>
  JSON.stringify([
    runningRoundOf(sketch).key,
    liveVariantsOf(sketch).map((variant) => [variant, variantContentHashOf(sketch, variant)]),
  ]);

export const recordCheckRenderFindings = (options: SketchCheck & RecordedFindings) => {
  const { revision, findings } = options;

  writeChangedDesignFile(fileOf(options), `${JSON.stringify({ revision, findings })}\n`);
};

export const recordedCheckRenderFindingsOf = (options: SketchCheck): CheckRenderFindings | null => {
  const file = fileOf(options);

  if (options.sketch.decision || !existsSync(file)) return null;

  try {
    const record = JSON.parse(readFileSync(file, 'utf8')) as Partial<RecordedFindings> | null;

    return record?.revision === checkRevisionOf(options.sketch) &&
      Array.isArray(record.findings?.issues) &&
      Array.isArray(record.findings.warnings)
      ? record.findings
      : null;
  } catch {
    return null;
  }
};
