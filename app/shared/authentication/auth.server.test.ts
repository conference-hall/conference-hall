import { userFactory } from 'tests/factories/users.ts';
import { db } from '../../../prisma/db.server.ts';
import { setLocaleCookie } from '../i18n/i18n.middleware.ts';
import { auth } from './auth.server.ts';

const AUTH_URL = 'http://localhost:3001/api/auth';

const fetchMock = vi.fn();

describe('auth user locale', () => {
  let localeCookie: string;

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('siteverify')) return Response.json({ success: true });
      if (url.includes('access_token')) return Response.json({ access_token: 'token', token_type: 'bearer' });
      if (url.includes('oauth2.googleapis.com/token')) {
        const profile = { sub: '1', name: 'Bruce Wayne', email: 'bruce@example.com', email_verified: true };
        return Response.json({ access_token: 'token', token_type: 'bearer', id_token: buildIdToken(profile) });
      }
      if (url.endsWith('/user/emails')) {
        return Response.json([{ email: 'bruce@example.com', primary: true, verified: true }]);
      }
      if (url.endsWith('/user')) return Response.json({ id: 1, name: 'Bruce Wayne', email: 'bruce@example.com' });
      throw new Error(`Unexpected request: ${url}`);
    });

    const cookie = await setLocaleCookie('fr');
    localeCookie = cookie['set-cookie'].split(';')[0];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores the request locale on email sign-up', async () => {
    const response = await post('/sign-up/email', localeCookie, {
      email: 'bruce@example.com',
      password: 'Password123',
      name: 'Bruce Wayne',
    });

    expect(response.status).toBe(200);
    const user = await db.user.findUniqueOrThrow({ where: { email: 'bruce@example.com' } });
    expect(user.locale).toBe('fr');
  });

  it('does not reveal an existing account through the sign-up response', async () => {
    const body = { email: 'bruce@example.com', password: 'Password123', name: 'Bruce Wayne' };

    const newAccount = await (await post('/sign-up/email', localeCookie, body)).json();
    const existingAccount = await (await post('/sign-up/email', localeCookie, body)).json();

    const generated = { id: expect.any(String), createdAt: expect.any(String), updatedAt: expect.any(String) };
    expect(existingAccount).toEqual({ ...newAccount, user: { ...newAccount.user, ...generated } });
  });

  it.each(['github', 'google'])('stores the request locale on first %s sign-in', async (provider) => {
    const signIn = await post('/sign-in/social', localeCookie, { provider, callbackURL: '/' });
    const { url } = await signIn.json();
    const state = new URL(url).searchParams.get('state');

    const response = await auth.handler(
      new Request(`${AUTH_URL}/callback/${provider}?code=code&state=${state}`, {
        headers: { cookie: `${localeCookie}; ${getCookies(signIn)}` },
      }),
    );

    expect(response.headers.get('location')).toBe('/');
    const user = await db.user.findUniqueOrThrow({
      where: { email: 'bruce@example.com' },
      include: { accounts: true },
    });
    expect(user.locale).toBe('fr');
    expect(user.accounts.map((account) => account.providerId)).toEqual([provider]);
  });

  it('rejects a locale update from the auth API', async () => {
    const user = await userFactory({ traits: ['clark-kent'], withPasswordAccount: true });
    const signIn = await post('/sign-in/email', localeCookie, { email: user.email, password: 'password' });

    const response = await post('/update-user', getCookies(signIn), { locale: 'zz' });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'FIELD_NOT_ALLOWED' });
    const { locale } = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(locale).toBe(user.locale);
  });
});

function post(path: string, cookie: string, body: Record<string, unknown>) {
  return auth.handler(
    new Request(`${AUTH_URL}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-captcha-response': 'captcha-token',
        origin: 'http://localhost:3001',
        cookie,
      },
      body: JSON.stringify(body),
    }),
  );
}

function buildIdToken(profile: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256' })}.${encode(profile)}.signature`;
}

function getCookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}
