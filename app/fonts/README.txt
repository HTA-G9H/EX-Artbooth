EX Artbooth UI font
===================

The app is set in HANKEN GROTESK, and the font is bundled here - the app is
offline, so nothing is fetched at runtime. No setup, no installation step.

  Family    Hanken Grotesk, by Alfredo Marco Pradil
  Licence   SIL Open Font License 1.1 - full text in OFL.txt
  Source    https://github.com/marcologous/hanken-grotesk
  Size      ~134 KB for 15 files

Why this font
-------------
The app was briefly set in Degular. Degular is a commercial face from OH no
Type Co. that cannot be redistributed, so shipping it was never possible -
it would only have worked on a machine that already had it installed.

Hanken Grotesk sits in the same register: humanist-geometric, large
x-height, open apertures, friendly without being cute, and it holds up at
the 12px label sizes this UI is full of. Crucially it also covers
Vietnamese, which the closest free Degular lookalikes do not.

The Vietnamese requirement
--------------------------
EX Artbooth ships an English and a Vietnamese UI, so the font MUST carry the
full Vietnamese diacritic set - stacked marks such as ẫ ặ ệ ễ ộ ổ ờ ự ữ ỹ.
A font that lacks them does not fail loudly; the browser silently falls back
to a different font for just those characters, so Vietnamese text ends up
visibly mismatched against the English next to it.

These popular faces have NO Vietnamese subset and were rejected for that
reason alone, despite looking close to Degular:

    Figtree, Outfit, Urbanist, Sora

What is in here
---------------
One file per weight per subset, each with its own unicode-range, so the
browser only decodes what it needs:

    HankenGrotesk-{400,500,600,700}-{latin,latin-ext,vietnamese}.woff2
    HankenGrotesk-400i-{latin,latin-ext,vietnamese}.woff2    (italic)

Weights are separate files rather than one variable font so that no weight
is ever synthesised - faked bold smears a geometric face. Cyrillic and Greek
are deliberately not bundled; adding them roughly doubles the size for
scripts this UI never shows.

Changing the font later
-----------------------
    node fontwork/install.js "Family Name" FamilySlug

That pulls the latin/latin-ext/vietnamese woff2 subsets into this folder and
writes the matching @font-face blocks to fontwork/faces.css, ready to paste
into styles.css below the --font-ui token. Only use a family whose licence
permits bundling - check for Vietnamese coverage first.

Verifying
---------
Open devtools in the app and run:

    document.fonts.check('16px "Hanken Grotesk"')

true means the bundled font is live; false means you are seeing the
system fallback.
