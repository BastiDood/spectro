import { serve } from 'inngest/sveltekit';

import { inngest } from './client/index.ts';
import { functions } from './functions/index.ts';

export const { GET, POST, PUT } = serve({ client: inngest, functions });
