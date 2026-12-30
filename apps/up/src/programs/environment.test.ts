import { describe, expect, it } from 'vitest';
import { changed, ownEnvironment, pastTheProxy } from './environment';

describe('the environment a terminal starts from', () => {
  const PNPM = {
    INIT_CWD: 'C:\\code\\gripterm', NODE: 'C:\\node\\node.exe', PNPM_SCRIPT_SRC_DIR: 'C:\\code\\gripterm', npm_command: 'run-script', npm_config_user_agent: 'pnpm/11', npm_execpath: 'x',
    npm_lifecycle_event: 'start', npm_lifecycle_script: 'x', npm_node_execpath: 'x', npm_package_json: 'x', npm_package_name: 'x', pnpm_config_verify_deps_before_run: 'false',
  };

  it('is the person\'s own, without what our way of starting has added', () => {
    const path = 'C:\\code\\gripterm\\node_modules\\.bin;C:\\npm\\pnpm\\dist\\node-gyp-bin;C:\\Windows;C:\\code\\other\\node_modules\\.bin';
    expect(ownEnvironment({ ...PNPM, Path: path, HOME: '/me', npm_config_registry: 'https://mine' }, ';')).toStrictEqual({
      Path: 'C:\\Windows;C:\\code\\other\\node_modules\\.bin', HOME: '/me', npm_config_registry: 'https://mine', TERM: 'xterm-256color', TERM_PROGRAM: 'gripterm', COLORTERM: 'truecolor',
    });
  });

  it('keeps everything when nobody has added anything', () => {
    expect(ownEnvironment({ PATH: '/bin:/code/node_modules/.bin', NODE: 'mine' }, ':')).toStrictEqual({ PATH: '/bin:/code/node_modules/.bin', NODE: 'mine', TERM: 'xterm-256color', TERM_PROGRAM: 'gripterm', COLORTERM: 'truecolor' });
  });

  it('says what terminal it is and that it is ours, not the console or the editor somebody started us from. A shortcut says nothing, and then agents draw other signs', () => {
    expect(ownEnvironment({ TERM: 'cygwin', TERM_PROGRAM: 'vscode', TERM_PROGRAM_VERSION: '1.99', LOST: undefined }, ';')).toStrictEqual({ TERM: 'xterm-256color', TERM_PROGRAM: 'gripterm', COLORTERM: 'truecolor' });
  });
});

it('does not carry how Windows is to treat the editor: a browser that finds it leaves its first process at once', () => {
  expect(ownEnvironment({ HOME: '/me', __COMPAT_LAYER: 'DetectorsAppHealth' }, ';')).toStrictEqual({ HOME: '/me', TERM: 'xterm-256color', TERM_PROGRAM: 'gripterm', COLORTERM: 'truecolor' });
});

describe('what an agent changes in it', () => {
  it('adds, replaces and takes away', () => {
    expect(changed({ A: '1', B: '2', C: '3' }, { A: null, B: 'two', D: '4' })).toStrictEqual({ B: 'two', C: '3', D: '4' });
  });

  it('finds a name in any case, as Windows does, and does not leave two of it', () => {
    expect(changed({ Path: 'x', SomeAgent: '1' }, { PATH: 'y', SOMEAGENT: null }, true)).toStrictEqual({ Path: 'y' });
    expect(changed({ Path: 'x' }, { PATH: 'y' }, false)).toStrictEqual({ Path: 'x', PATH: 'y' });
  });
});

describe('this computer itself', () => {
  it('is reached past a proxy, and whatever goes past it already still does', () => {
    expect([
      pastTheProxy({ HTTP_PROXY: 'http://p' }), pastTheProxy({ https_proxy: 'http://p', no_proxy: 'localhost, .corp,' }), pastTheProxy({ ALL_PROXY: 'socks5://p', NO_PROXY: 'a', no_proxy: 'b' }),
      pastTheProxy({ HTTP_PROXY: 'http://p', NO_PROXY: '*' }), pastTheProxy({ HTTP_PROXY: 'http://p', NO_PROXY: '127.0.0.1,x' }),
    ]).toStrictEqual([{ NO_PROXY: '127.0.0.1' }, { no_proxy: 'localhost,.corp,127.0.0.1' }, { NO_PROXY: 'a,127.0.0.1', no_proxy: 'b,127.0.0.1' }, { NO_PROXY: '*' }, { NO_PROXY: '127.0.0.1,x' }]);
  });

  it('needs nothing where no proxy is named: that alone would make some programs forget the one of Windows', () => {
    expect([pastTheProxy({ PATH: 'x', MY_HTTP_PROXY: 'x' }), pastTheProxy({ NO_PROXY: 'x' })]).toStrictEqual([{}, {}]);
  });
});
