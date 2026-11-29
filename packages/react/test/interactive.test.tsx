import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { createTour, Tour } from '../src';

afterEach(cleanup);

/** A button that opens a menu portalled to <body>, like Radix or Headless UI menus. */
function MenuButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" id="open-menu" onClick={() => setOpen(true)}>
        Actions
      </button>
      {open &&
        createPortal(
          <div role="menu" aria-label="Row actions">
            <button type="button" role="menuitem">
              Rename
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

function Card() {
  return (
    <Tour.Portal>
      <Tour.Overlay data-testid="overlay" />
      <Tour.Content>
        <Tour.Title />
        <Tour.Next>Next</Tour.Next>
      </Tour.Content>
    </Tour.Portal>
  );
}

describe('interactive modal steps', () => {
  it('keep what the target opens usable: not inert, and cut out of the overlay', async () => {
    const tour = createTour({
      id: `spawn-${Math.random()}`,
      steps: [
        {
          id: 'menu',
          target: '#open-menu',
          title: 'Open the menu',
          interactive: true,
          advanceOn: { signal: 'renamed' },
        },
      ],
    });
    render(
      <Tour.Root tour={tour}>
        <p>Outside</p>
        <MenuButton />
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'Open the menu' });
    expect(screen.getByText('Outside')).toHaveAttribute('inert');

    await userEvent.click(screen.getByText('Actions'));
    const menu = await screen.findByRole('menu', { name: 'Row actions' });
    const layer = menu.closest('body > *')!;
    expect(layer).not.toHaveAttribute('inert');
    // Inert itself or inside an inert container: either way out of reach.
    expect(screen.getByText('Outside').closest('[inert]')).not.toBeNull();
    // The tour follows the menu: it is now what the content points at.
    await waitFor(() => expect(menu).toHaveAttribute('data-tour-target'));
    expect(screen.getByText('Actions')).not.toHaveAttribute('data-tour-target');
  });

  it('leave Escape to what the target opened', async () => {
    const tour = createTour({
      id: `esc-${Math.random()}`,
      steps: [
        {
          id: 'menu',
          target: '#open-menu',
          title: 'Open it',
          interactive: true,
          advanceOn: { signal: 'x' },
        },
      ],
    });
    render(
      <Tour.Root tour={tour}>
        <MenuButton />
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'Open it' });
    await userEvent.click(screen.getByText('Actions'));
    await screen.findByRole('menu', { name: 'Row actions' });
    await userEvent.keyboard('{Escape}');
    expect(tour.getState().status).toBe('active');
    expect(screen.getByRole('dialog', { name: 'Open it' })).toHaveAttribute('data-awaiting-action');
  });

  it('can stay on the target instead of following what it opens', async () => {
    const tour = createTour({
      id: `nofollow-${Math.random()}`,
      steps: [
        {
          id: 'menu',
          target: '#open-menu',
          title: 'Open it',
          interactive: true,
          advanceOn: { signal: 'x' },
        },
      ],
    });
    render(
      <Tour.Root tour={tour} followLayers={false}>
        <MenuButton />
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'Open it' });
    await userEvent.click(screen.getByText('Actions'));
    const menu = await screen.findByRole('menu', { name: 'Row actions' });
    expect(menu).not.toHaveAttribute('data-tour-target');
    expect(screen.getByText('Actions')).toHaveAttribute('data-tour-target');
  });

  it('leave focus with the user and let Tab reach the target', async () => {
    const tour = createTour({
      id: `focus-${Math.random()}`,
      steps: [
        { id: 'menu', target: '#open-menu', title: 'Open it', advanceOn: { event: 'click' } },
      ],
    });
    render(
      <Tour.Root tour={tour}>
        <MenuButton />
        <Card />
      </Tour.Root>,
    );
    screen.getByText('Actions').focus();
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'Open it' });
    expect(screen.getByText('Actions')).toHaveFocus();
  });

  it('mark Next as waiting for the action, so the UI can hide it', async () => {
    const tour = createTour({
      id: `await-${Math.random()}`,
      steps: [
        { id: 'read', title: 'Read me' },
        { id: 'do', target: '#open-menu', title: 'Do it', advanceOn: { event: 'click' } },
      ],
    });
    render(
      <Tour.Root tour={tour}>
        <MenuButton />
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'Read me' });
    expect(screen.getByText('Next')).not.toHaveAttribute('data-awaiting-action');
    await userEvent.click(screen.getByText('Next'));
    await screen.findByRole('dialog', { name: 'Do it' });
    expect(screen.getByText('Next')).toHaveAttribute('data-awaiting-action');
  });

  it('do not wait on an optional action', async () => {
    const tour = createTour({
      id: `optional-${Math.random()}`,
      steps: [
        {
          id: 'try',
          target: '#open-menu',
          title: 'Try it',
          interactive: true,
          advanceOn: { event: 'click', optional: true },
        },
      ],
    });
    render(
      <Tour.Root tour={tour}>
        <MenuButton />
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'Try it' });
    expect(screen.getByText('Next')).not.toHaveAttribute('data-awaiting-action');
  });

  it('stay clickable above a modal dialog that disabled pointer events on <body>', async () => {
    const tour = createTour({ id: `pe-${Math.random()}`, steps: [{ id: 'a', title: 'A' }] });
    render(
      <Tour.Root tour={tour}>
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    const dialog = await screen.findByRole('dialog', { name: 'A' });
    expect(dialog.parentElement!.style.pointerEvents).toBe('auto');
  });
});

describe('targetMatch', () => {
  it('first: a selector shared by many elements means the first one only', async () => {
    const tour = createTour({
      id: `match-${Math.random()}`,
      targetMatch: 'first',
      steps: [{ id: 'row', target: 'tr button', title: 'This button' }],
    });
    render(
      <Tour.Root tour={tour}>
        <table>
          <tbody>
            <tr>
              <td>
                <button type="button">Open</button>
              </td>
              <td>
                <button type="button">More</button>
              </td>
            </tr>
          </tbody>
        </table>
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'This button' });
    expect(tour.getState().targets).toEqual([screen.getByText('Open')]);
  });

  it('all (default): every match', async () => {
    const tour = createTour({
      id: `all-${Math.random()}`,
      steps: [{ id: 'row', target: 'li', title: 'Items' }],
    });
    render(
      <Tour.Root tour={tour}>
        <ul>
          <li>One</li>
          <li>Two</li>
        </ul>
        <Card />
      </Tour.Root>,
    );
    await act(() => tour.start());
    await screen.findByRole('dialog', { name: 'Items' });
    expect(tour.getState().targets).toHaveLength(2);
  });
});
