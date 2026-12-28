/**
 * The icons of Seti as VS Code 1.151.0 has them (MIT, see seti.LICENSE.txt), for the endings and the names of files.
 *
 * Each line: the place of the sign in the font, its colour, then the endings; a whole
 * name has a sign of equality before it.
 */
export const SETI = `
E001 519aba r rhistory rmd rprofile rt
E003 519aba ad argdown
E004 cc3e44 asm s
E005 a074c4 flac mp3 ogg wav
E006 cbcb41 =babel.config.cjs =babel.config.js =babel.config.json babelrc babelrc.cjs babelrc.js
E007 4d5a5e bazelrc
E007 8dc149 =build =build.bazel =workspace =workspace.bazel bazel bazelignore bazelversion build bzl workspace
E008 519aba bicep
E009 e37933 =bower.json bowerrc
E00A cc3e44 bsl
E00B 519aba cs csx
E00C 519aba c i
E00C a074c4 h
E00C cbcb41 m
E00D cc3e44 cake
E00E cc3e44 ctp
E012 519aba =changelog =changelog.md =changelog.txt =changes =changes.md =changes.txt =version =version.md =version.txt
E012 6d8086 tmp
E013 519aba edn
E013 8dc149 clj cljc cljs cljx clojure
E014 8dc149 codeclimate.yml
E015 a074c4 code-search
E016 cbcb41 coffee iced litcoffee
E018 519aba cfc cfm
E019 6d8086 =.env =.flaskenv =gitconfig =mime.types =user-dirs.dirs cfg conf config directory direnv editorconfig env htaccess properties repo slugignore static toml
E01A 519aba c++ c++m cc ccm cpp cppm cxx cxxm h.in hpp.in ii inl ino ipp ixx mpp mxx tpp txx
E01A a074c4 h++ hh hpp hxx
E01A cbcb41 mm
E01B d4d7d6 cr
E01C d4d7d6 ecr slang
E01D 519aba css css.map sss
E01E 8dc149 csv
E01F 8dc149 cu
E01F a074c4 cuh hu
E020 cc3e44 d
E021 519aba dart
E022 519aba soql
E022 f55385 dsql sql
E025 4d5a5e dockerignore
E025 519aba =containerfile =dockerfile containerfile dockerfile
E025 8dc149 =docker-healthcheck
E027 cbcb41 ejs
E028 a074c4 ex
E029 a074c4 exs
E02A 519aba elm
E02C 4d5a5e eslintignore
E02C a074c4 =eslint.config.js eslintrc eslintrc.cjs eslintrc.js eslintrc.json eslintrc.yaml eslintrc.yml
E02D 519aba sol
E02E 519aba fs fsi fsscript fsx
E02F cbcb41 ico
E030 e37933 =firebase.json firebaserc
E031 e37933 =geckodriver
E033 cc3e44 eot otf ttf woff woff2
E034 41535b =.vscodeignore =commit_editmsg =merge_msg git-blame-ignore-revs gitattributes gitconfig gitignore gitignore_global gitkeep gitmodules
E037 d4d7d6 github-issues
E038 e37933 gitlab-ci.yml
E039 519aba article slide
E03A 519aba go
E03B 519aba gd
E03B a074c4 tscn
E03B cbcb41 tres
E03B cc3e44 godot
E03C 519aba gradle
E03D 8dc149 groovy gsp gvy jenkinsfile nf
E03E f55385 gql graphql graphqls
E03F e37933 =gruntfile.babel.js =gruntfile.coffee =gruntfile.js
E040 cc3e44 =gulpfile =gulpfile.js
E041 e37933 hack
E042 cc3e44 haml
E043 519aba happenings
E044 a074c4 hs lhs
E045 519aba hxp
E045 a074c4 hxml
E045 cbcb41 hxs
E045 e37933 hx
E046 a074c4 =procfile
E047 cc3e44 =mix
E048 519aba aspx cshtml razor
E048 8dc149 ascx
E048 cbcb41 asax master
E048 e37933 asp component htm html jshtm jsp mdoc rhtml shtml volt xht xhtml
E049 cc3e44 erb erb.html html.erb
E04A 41535b ds_store
E04B cbcb41 ai
E04C a074c4 avif gif jpeg jpg png pxm svgx tiff webp
E04D 519aba =readme =readme.md =readme.txt
E04E 519aba =ionic.config.json =ionic.project
E04F cc3e44 jade
E050 519aba class
E050 cc3e44 classpath jav java
E051 519aba jscsrc jshintrc
E051 cbcb41 =jakefile cjs cjs.map es es5 es6 es7 js js.map mjs mjs.map pac
E051 e37933 spec.cjs spec.js spec.mjs test.cjs test.js test.mjs
E052 cc3e44 =jenkinsfile
E053 cc3e44 jinja jinja2
E055 8dc149 =swagger.json =swagger.yaml =swagger.yml
E055 cbcb41 =.babelrc.json =.devcontainer.json =.ember-cli =.watchmanconfig =argv.json =bun.lock =composer.lock =devcontainer.json =extensions.json =jsconfig.json =keybindings.json =launch.json =mcp.json =profiles.json =settings.json =tasks.json =typedoc.json code-profile code-workspace color-theme.json cson geojson har hintrc icon-theme.json jsfmtrc jslintrc json jsonc jsonl jsonld language-configuration.json ndjson swcrc toolset.jsonc ts.map tsbuildinfo vuerc webmanifest
E056 a074c4 jl
E057 8dc149 =karma.conf.cjs =karma.conf.coffee =karma.conf.js =karma.conf.mjs
E058 e37933 kt kts
E059 519aba less
E05A cbcb41 =copying =copying.md =copying.txt =licence =licence.md =licence.txt =license =license.md =license.txt
E05A cc3e44 =contributing =contributing.md =contributing.txt
E05A e37933 =compiling =compiling.md =compiling.txt
E05B 8dc149 liquid
E05C 519aba ls
E05D 8dc149 cer cert crt key pem
E05E 519aba lua
E05F 519aba =cmakelists.txt
E05F 6d8086 =omakefile
E05F a074c4 =qmakefile
E05F e37933 =gnumakefile =makefile =ocamlmakefile mak mk
E060 519aba =skill.md agent.md chatmode.md copilot-instructions.md copilotmd instructions.md markdn markdown md mdown mdtext mdtxt mdwn mkd mkdn prompt.md ron ronn workbook
E061 cc3e44 =mvnw =pom.xml
E062 cc3e44 mdo
E063 e37933 handlebars hbs hjs mustache stache
E065 cbcb41 nim nims
E066 519aba ipynb
E067 41535b npm-debug.log
E067 cc3e44 npmignore npmrc
E068 41535b =npm-debug.log
E069 8dc149 nj njk njs nunj nunjs nunjucks
E06A e37933 cmx cmxa ml mli
E06B e37933 odata
E06C a074c4 pddl
E06D cc3e44 pdf
E06E 519aba pl pm pod psgi t
E06F 519aba psd
E070 a074c4 php php.inc php4 php5 phtml
E071 e37933 pipeline
E072 8dc149 plan
E073 e37933 =platformio.ini
E074 519aba ps1 psd1 psm1 psrc pssc
E075 519aba prisma
E077 e37933 pro
E078 cc3e44 pug
E079 cbcb41 epp pp
E07A d4d7d6 purs
E07B 519aba =sconscript =sconstruct cpy gyp gypi ipy py pyi pyt pyw rpy
E07D 519aba cjsx jsx tsx
E07D e37933 spec.jsx spec.tsx test.jsx test.tsx
E07E cc3e44 re
E07F cc3e44 res
E07F f55385 resi
E080 cc3e44 =rollup.config.js
E081 cc3e44 =appfile =appraisals =berksfile =berksfile.lock =brewfile =capfile =cheffile =dangerfile =deliverfile =fastfile =gemfile =guardfile =gymfile =hobofile =matchfile =podfile =puppetfile =rakefile =rantfile =scanfile =snapfile =thorfile =vagrantfile gemspec podspec rake rb rbi rbx rjs ru
E082 6d8086 rs
E083 519aba apex cls
E084 f55385 =sass-lint.yml sass scss
E085 519aba sbt
E086 cc3e44 scala
E089 8dc149 =.envrc =.hushlogin =apkbuild =bashrc_apple_terminal =pkgbuild =zlogin =zlogout =zprofile =zshenv =zshrc =zshrc_apple_terminal bash bash_aliases bash_login bash_logout bash_profile bashrc csh cshrc ebuild eclass fish ksh profile sh tcshrc xprofile xsession xsessionrc yash_profile yashrc zlogin zlogout zprofile zsh zsh-theme zshenv zshrc
E08A e37933 slim
E08B cbcb41 smarty.tpl tpl
E08C 8dc149 springbeans
E08D 4d5a5e stylelintignore
E08D d4d7d6 =stylelint.config.cjs =stylelint.config.js =stylelint.config.mjs stylelintrc stylelintrc.js stylelintrc.json stylelintrc.yaml stylelintrc.yml
E08E 8dc149 styl
E08F e37933 sublime-project sublime-workspace
E090 cc3e44 svelte
E091 519aba 3dm 3ds dae obj stl
E091 a074c4 svg
E092 e37933 swift
E093 a074c4 tf tf.json tfvars tfvars.json
E094 519aba ctx ltx tex
E094 cbcb41 bbx cbx sty
E094 d4d7d6 ins
E094 e37933 dtx
E096 d4d7d6 =todo =todo.md =todo.txt
E097 519aba =tsconfig.json
E098 8dc149 twig
E099 519aba cts mts ts
E099 e37933 spec.ts test.ts
E09A 6d8086 vala vapi
E09B f55385 avi mov mp4 mpg ogv webm
E09C cbcb41 =vite.config.cjs =vite.config.cts =vite.config.js =vite.config.mjs =vite.config.mts =vite.config.ts
E09D 8dc149 vue
E09E a074c4 wasm
E09F a074c4 wat
E0A0 519aba =webpack.common.cjs =webpack.common.js =webpack.common.mjs =webpack.common.ts =webpack.config.build.cjs =webpack.config.build.js =webpack.config.build.mjs =webpack.config.build.ts =webpack.config.cjs =webpack.config.js =webpack.config.mjs =webpack.config.ts =webpack.dev.cjs =webpack.dev.js =webpack.dev.mjs =webpack.dev.ts =webpack.prod.cjs =webpack.prod.js =webpack.prod.mjs =webpack.prod.ts
E0A1 519aba wgt
E0A2 519aba bat cmd
E0A3 519aba doc docx
E0A4 8dc149 xls xlsx
E0A5 e37933 atom axaml axml bpmn cpt csl csproj csproj.user dita ditamap dtd dtml ent fsproj fxml iml isml jmx launch menu mod mxml nuspec opml owl proj props pt publishsettings pubxml pubxml.user rbxlx rbxmx rdf rng rss shproj slnx storyboard targets tld tmx vbproj vbproj.user vcxproj vcxproj.filters wixproj wsdl wxi wxl wxs xaml xbl xib xlf xliff xml xoml xpdl xsd xul
E0A6 519aba =yarn.clean =yarn.lock
E0A7 a074c4 cff eyaml eyml winget yaml yaml-tmlanguage yaml-tmpreferences yaml-tmtheme yml
E0A8 e37933 zig
E0A9 6d8086 zip
E0A9 cc3e44 jar
`;
