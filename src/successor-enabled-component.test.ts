import type {
  PluginNoticeComponent,
  PluginNoticeComponentShowNoticeOptions
} from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { NoticeButton } from '@mnaoumov/obsidian-lib/notice-buttons';
import type {
  App as AppOriginal,
  Notice
} from 'obsidian';

import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { waitForAllAsyncOperations } from '@mnaoumov/typescript-test-toolkit/async-operation-tracking';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { SuccessorEnabledComponent } from './successor-enabled-component.ts';

interface PluginLifecycle {
  readonly uninstallPlugin: (id: string) => Promise<void>;
}

const PLUGIN_ID = 'consistent-attachments-and-links';
const PLUGIN_NAME = 'Consistent Attachments and Links';
const SUCCESSOR_PLUGIN_ID = 'vault-caretaker';
const SUCCESSOR_PLUGIN_NAME = 'Vault Caretaker';

let appMock: App;
let app: AppOriginal;
type ShowNotice = (message: DocumentFragment | string, options?: PluginNoticeComponentShowNoticeOptions) => Notice;

let showNotice: ReturnType<typeof vi.fn<ShowNotice>>;
let uninstallPlugin: ReturnType<typeof vi.fn<(id: string) => Promise<void>>>;

beforeEach(() => {
  vi.useFakeTimers();
  appMock = App.createConfigured__();
  appMock.workspace.onLayoutReady = vi.fn((callback: () => void) => {
    callback();
  });
  app = appMock.asOriginalType__();
  uninstallPlugin = vi.fn<(id: string) => Promise<void>>(() => noopAsync());
  const lifecycle: PluginLifecycle = { uninstallPlugin };
  Object.assign(appMock.plugins, lifecycle);
  showNotice = vi.fn<ShowNotice>(() => strictProxy<Notice>({}));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SuccessorEnabledComponent', () => {
  it('should report the successor as not enabled when it is not installed', () => {
    expect(createComponent().isSuccessorEnabled()).toBe(false);
  });

  it('should report the successor as enabled once it is enabled', () => {
    enableSuccessor();

    expect(createComponent().isSuccessorEnabled()).toBe(true);
  });

  it('should show no notice while the successor is not enabled', async () => {
    await loadComponent(createComponent());

    expect(showNotice).not.toHaveBeenCalled();
  });

  it('should show no notice when it is unloaded before the layout is ready', async () => {
    enableSuccessor();
    let onLayoutReady: (() => void) | undefined;
    appMock.workspace.onLayoutReady = vi.fn((callback: () => void) => {
      onLayoutReady = callback;
    });
    const component = createComponent();
    await loadComponent(component);
    component.unload();

    ensureNonNullable(onLayoutReady)();
    await vi.runAllTimersAsync();

    expect(showNotice).not.toHaveBeenCalled();
  });

  it('should show the notice saying the successor replaces this plugin once the successor is enabled', async () => {
    enableSuccessor();

    await loadComponent(createComponent());

    const noticeEl = renderedNotice();
    expect(noticeEl.textContent).toContain(
      `${SUCCESSOR_PLUGIN_NAME} is enabled and replaces ${PLUGIN_NAME}, which no longer does anything.`
        + ' Uninstall it.'
    );
    expect([...noticeEl.querySelectorAll('code')].map((codeEl) => codeEl.textContent)).toEqual([
      SUCCESSOR_PLUGIN_NAME,
      PLUGIN_NAME
    ]);
  });

  it('should style both plugin names as rendered inline code, which a bare code element is not inside a notice', async () => {
    enableSuccessor();

    await loadComponent(createComponent());

    for (const codeEl of renderedNotice().querySelectorAll('code')) {
      expect(codeEl.parentElement?.matches('.markdown-rendered.code')).toBe(true);
    }
  });

  it('should keep the notice up until the button is used: no timeout, no hiding on click and no close button', async () => {
    enableSuccessor();

    await loadComponent(createComponent());

    expect(ensureNonNullable(showNotice.mock.calls[0])[1]).toMatchObject({ shouldHideOnClick: false, shouldShowCloseButton: false });
  });

  it('should offer exactly one button, uninstall, as the call to action', async () => {
    enableSuccessor();

    await loadComponent(createComponent());

    expect(noticeButtons()).toEqual([expect.objectContaining({ isCta: true, shouldHideNotice: false, text: 'Uninstall' })]);
    expect(buttons(renderedNotice())).toHaveLength(0);
  });

  it('should uninstall the plugin from the uninstall button', async () => {
    enableSuccessor();
    await loadComponent(createComponent());

    await ensureNonNullable(noticeButtons()[0]).onClick();

    expect(uninstallPlugin).toHaveBeenCalledWith(PLUGIN_ID);
  });

  it('should render the same message and button as a banner', async () => {
    const containerEl = createDiv();

    createComponent().renderBanner(containerEl);

    expect(containerEl.textContent).toContain(`is enabled and replaces ${PLUGIN_NAME}`);
    const buttonEls = buttons(containerEl);
    expect(buttonEls.map((buttonEl) => buttonEl.textContent)).toEqual(['Uninstall']);
    expect(buttonEls[0]?.classList.contains('mod-cta')).toBe(true);
    expect(buttonEls[0]?.parentElement?.classList.contains('consistent-attachments-and-links-successor-enabled-buttons')).toBe(true);

    ensureNonNullable(buttonEls[0]).click();
    await waitForAllAsyncOperations();

    expect(uninstallPlugin).toHaveBeenCalledWith(PLUGIN_ID);
  });
});

function buttons(containerEl: HTMLElement): HTMLButtonElement[] {
  return [...containerEl.querySelectorAll('button')];
}

function createComponent(): SuccessorEnabledComponent {
  return new SuccessorEnabledComponent({
    app,
    pluginId: PLUGIN_ID,
    pluginName: PLUGIN_NAME,
    pluginNoticeComponent: strictProxy<PluginNoticeComponent>({ showNotice }),
    successorPluginId: SUCCESSOR_PLUGIN_ID,
    successorPluginName: SUCCESSOR_PLUGIN_NAME
  });
}

function enableSuccessor(): void {
  appMock.plugins.enabledPlugins.add(SUCCESSOR_PLUGIN_ID);
}

async function loadComponent(component: SuccessorEnabledComponent): Promise<void> {
  component.load();
  await vi.runAllTimersAsync();
  await waitForAllAsyncOperations();
}

function noticeButtons(): readonly NoticeButton[] {
  return ensureNonNullable(ensureNonNullable(showNotice.mock.calls[0])[1]?.buttons);
}

function renderedNotice(): HTMLElement {
  expect(showNotice).toHaveBeenCalledOnce();
  const containerEl = createDiv();
  const message = ensureNonNullable(showNotice.mock.calls[0])[0];
  containerEl.append(message);
  return containerEl;
}
