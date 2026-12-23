import { useState } from 'preact/hooks';
import { addressEnding, normalizeAddress } from '../bluetooth/address';
import { addressRequest, type AddressRequest } from './cube';
import { Dialog } from './parts';

export function AddressDialog() {
  const request = addressRequest.value;
  // Every request starts with a fresh form.
  return request && <AddressForm key={request.rejected ?? ''} request={request} />;
}

function AddressForm({ request: { name, rejected, answer } }: { request: AddressRequest }) {
  const [text, setText] = useState(rejected ?? '');
  const [problem, setProblem] = useState(
    rejected ? `The cube's data can't be read with ${rejected}. Check the address.` : '',
  );
  const ending = addressEnding(name);

  const submit = (event: Event) => {
    event.preventDefault();
    const address = normalizeAddress(text);
    if (address) answer(address);
    else setProblem('An address has six pairs of digits and letters from A to F, like 0C:3D:5E:BD:A2:6E.');
  };

  return (
    <Dialog title="Enter your cube's Bluetooth address" onClose={() => answer(null)}>
      <form class="address-form" onSubmit={submit}>
        {problem && (
          <p class="problem" role="alert">
            {problem}
          </p>
        )}
        <p>
          The cube encrypts its turns with this address, and Chrome doesn't show it to web pages. You need it only once
          per cube.
        </p>
        <p>
          <strong>On a Mac:</strong> leave this window open, hold Option and click the Bluetooth icon in the menu bar.
          The address is listed under {name}.
        </p>
        <p>
          <strong>On Linux:</strong> leave this window open and run <code>bluetoothctl devices</code> in a terminal.
        </p>
        <p>
          <strong>On Windows, or if it isn't listed:</strong> Cancel, open <code>chrome://flags/#enable-experimental-web-platform-features</code>{' '}
          in a new tab, choose Enabled and restart Chrome. Then the app reads the address by itself.
        </p>
        <label for="address">Address</label>
        <input
          id="address"
          value={text}
          autofocus
          autocomplete="off"
          spellcheck={false}
          placeholder="0C:3D:5E:BD:A2:6E"
          onInput={(event) => setText(event.currentTarget.value)}
        />
        {ending && <p class="muted">It ends in {ending}, like the name of your cube.</p>}
        <footer>
          <button type="button" class="push" onClick={() => answer(null)}>
            Cancel
          </button>
          <button type="submit" class="primary">
            Connect
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
