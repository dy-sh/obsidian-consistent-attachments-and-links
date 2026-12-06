import { assertCleanDependencies } from '@mnaoumov/typescript-dev-toolkit/check-dependencies';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';

await wrapCliTask(() => assertCleanDependencies());
