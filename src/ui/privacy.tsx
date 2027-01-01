import policy from '../../docs/privacy/index.html?raw';
import { Dialog } from './parts';

/** The same text as on the web, so that they can't say different things. */
const TEXT = /<main>([^]*)<\/main>/.exec(policy)![1];

export const PrivacyDialog = ({ onClose }: { onClose: () => void }) => (
  <Dialog title="Privacy policy" class="legal" onClose={onClose}>
    <div class="policy" dangerouslySetInnerHTML={{ __html: TEXT }} />
  </Dialog>
);
