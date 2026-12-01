import { authStore, AuthError } from './authStore';
import type { AuthSession } from './types';

type Step = 'welcome' | 'login' | 'register';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class AuthGate {
  private readonly root = $('authGate');
  private readonly resumeBtn = $<HTMLButtonElement>('authResume');
  private readonly loginForm = $<HTMLFormElement>('authLoginForm');
  private readonly registerForm = $<HTMLFormElement>('authRegisterForm');

  constructor(private readonly onReady: (session: AuthSession) => void) {
    this.bind();
  }

  public async show(): Promise<void> {
    this.root.hidden = false;
    const saved = authStore.identity;
    if (saved) {
      const label = saved.kind === 'account' ? `Continue as ${saved.name}` : `Resume as ${saved.name}`;
      this.resumeBtn.textContent = label;
      this.resumeBtn.hidden = false;
    } else {
      this.resumeBtn.hidden = true;
    }
    this.setStep('welcome');
  }

  private hide(): void {
    this.root.hidden = true;
  }

  private setStep(step: Step): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('.authStep')) {
      el.hidden = el.dataset.step !== step;
    }
    for (const el of this.root.querySelectorAll<HTMLElement>('.authError')) {
      el.textContent = '';
    }
    const focusTarget = this.root.querySelector<HTMLElement>(`.authStep[data-step="${step}"] input`);
    queueMicrotask(() => focusTarget?.focus());
  }

  private errorIn(form: HTMLFormElement, message: string): void {
    const el = form.querySelector<HTMLElement>('.authError');
    if (el) el.textContent = message;
  }

  private setBusy(form: HTMLFormElement, busy: boolean): void {
    for (const el of form.querySelectorAll<HTMLButtonElement>('button')) el.disabled = busy;
    form.setAttribute('aria-busy', String(busy));
  }

  private finish(session: AuthSession): void {
    this.hide();
    this.onReady(session);
  }

  private bind(): void {
    $('authGuest').addEventListener('click', async () => {
      const button = $<HTMLButtonElement>('authGuest');
      button.disabled = true;
      try {
        this.finish(await authStore.playAsGuest());
      } catch (err) {
        button.disabled = false;
        alert(err instanceof AuthError ? err.message : 'Unable to start guest session.');
      }
    });

    this.resumeBtn.addEventListener('click', async () => {
      const identity = authStore.identity;
      const token = authStore.token;
      if (!identity || !token) {
        this.resumeBtn.hidden = true;
        return;
      }
      this.finish({ token, identity });
    });

    $('authGoLogin').addEventListener('click', () => this.setStep('login'));
    $('authGoRegister').addEventListener('click', () => this.setStep('register'));

    for (const back of this.root.querySelectorAll<HTMLButtonElement>('[data-back]')) {
      back.addEventListener('click', () => {
        this.setStep('welcome');
      });
    }

    this.loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(this.loginForm);
      this.setBusy(this.loginForm, true);
      try {
        this.finish(
          await authStore.login({
            username: String(data.get('username') ?? ''),
            password: String(data.get('password') ?? ''),
          })
        );
      } catch (err) {
        this.errorIn(this.loginForm, err instanceof AuthError ? err.message : 'Sign in failed.');
      } finally {
        this.setBusy(this.loginForm, false);
      }
    });

    this.registerForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(this.registerForm);
      const username = String(data.get('username') ?? '').trim();
      const password = String(data.get('password') ?? '');
      const passwordConfirmation = String(data.get('passwordConfirmation') ?? '');
      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
        this.errorIn(this.registerForm, 'Usernames are 3–24 characters: letters, numbers, and underscores only.');
        return;
      }
      if (password.length < 8) {
        this.errorIn(this.registerForm, 'Passwords need at least 8 characters.');
        return;
      }
      if (password !== passwordConfirmation) {
        this.errorIn(this.registerForm, 'The passwords do not match.');
        return;
      }
      this.setBusy(this.registerForm, true);
      try {
        this.finish(
          await authStore.register({
            username,
            password,
            passwordConfirmation,
          })
        );
      } catch (err) {
        this.errorIn(this.registerForm, err instanceof AuthError ? err.message : 'Registration failed.');
      } finally {
        this.setBusy(this.registerForm, false);
      }
    });
  }
}
