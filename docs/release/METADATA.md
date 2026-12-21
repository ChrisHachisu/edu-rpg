# App Store metadata: Quest of Knowledge 1.0 (English + Japanese)

Status: DRAFT for Chris. Nothing is entered in App Store Connect. Updated 2026-12-22 from the Nov 26 draft
(`autoloop/day4/store/LISTING-DRAFT.md`): Japanese is now always kanji with **furigana on/off** (owner,
10 Dec; the kana-only mode is gone), answers are pick-one or keypad, quiz bank v2 is "school level per grade",
and "kids"/"children" were taken out of the keywords because "For Kids"/"For Children" wording is reserved
for the Kids Category (Guideline 2.3.8) and we recommend not joining it for 1.0.

## Apple limits (read 2026-12-21/22 on developer.apple.com)

| Field | Limit | Notes |
|---|---|---|
| Name | 2-30 characters | locked once submitted, editable with a new version |
| Subtitle | 30 characters | |
| Promotional text | 170 characters | editable any time without review |
| Description | 4,000 characters | |
| Keywords | **100 bytes** (not characters), comma separated | each keyword "more than two characters"; do not repeat the app or company name. Japanese is 3 bytes per character in UTF-8. |
| What's New | 4,000 characters | for a 1.0 ASC may not show it (GUESS); keep the text ready |
| Support URL / Marketing URL | must include `https://` | support required, marketing optional |
| Copyright | "year owner" | e.g. `2026 合同会社ChalkMap` (legal name to confirm) |

Counts below were measured with Python (`len()` = characters, `len(s.encode())` = bytes).

Facts used (from code): story = the Demon King (EN Malachar / JA 魔王マラカール) stole the world's knowledge
and shattered the crystal of Eldrabia; 5 acts; battles are turn based and every attack/dodge is a math
question; grades kindergarten to 6, changeable in Settings; quiz bank v2 is arithmetic and number sense only
(counting, + − × ÷, fractions, decimals, order of operations, rounding, area, percentages by grade;
`dq-tiles.js` QUIZ BANK v2 header); answers by tapping one of four or by number keypad; quiz timer
can be turned off; English and Japanese, furigana on/off; save slots on the device; no network, ads, purchases
or accounts. Do **not** claim curriculum alignment (MEXT/Common Core), learning outcomes or awards.

---

## English

**Name** (18/30): `Quest of Knowledge`

**Subtitle** (25/30): `A math quiz adventure RPG`
Alternatives: `Fight monsters with math` (24) · `A math RPG for grades K-6` (25)

**Promotional text** (150/170):
Answer math questions to battle monsters and win back the knowledge the Demon King stole. Five acts, grades K to 6. No ads, no purchases, no accounts.

**Keywords** (100/100 bytes):
`math,arithmetic,fractions,multiplication,division,times tables,grade school,learning,fantasy,offline`
("quest", "knowledge" are in the name; "quiz", "adventure", "RPG" are in the subtitle, which Apple also indexes.)

**Description** (1,514/4,000 characters):

Quest of Knowledge is a fantasy role-playing game where you fight with answers.

The Demon King has stolen the world's knowledge. The great crystal of Eldrabia lies shattered in five shards, and the books of the land have gone blank. A young hero sets out to bring the light back.

Walk the world map, talk to villagers, take on quests, and explore caves, forests, mines, ruins and a castle full of puzzles. When a monster appears, so does a math question. Answer it to strike. Answer again when the monster attacks to dodge.

LEARNING THAT FITS THE PLAYER
- Choose a grade from kindergarten to grade 6, and change it any time in Settings.
- Questions follow each grade: counting, addition and subtraction, multiplication and division, fractions, decimals, and more for older players.
- Tap one of four answers, or type the number on the keypad.
- A wrong answer costs a little health, but the adventure never gets stuck. The quiz timer can be switched off.

A REAL ADVENTURE
- Five acts, many towns and dungeons, from the green fields of Greenhollow to the Demon Castle.
- Each dungeon has its own trick: tides, light, wind, ice and more.
- Bosses, treasure chests, new equipment and a self-filling map.

MADE FOR FAMILIES
- Plays in English or Japanese. Japanese uses kanji, with furigana you can turn on or off.
- Five save slots on the device, so siblings can each keep their own adventure.
- No ads, no in-app purchases, no accounts, no chat.
- Works without an internet connection. The game collects no data.

> Check before pasting (lead/AUDIT): "self-filling map" (automap shipped in ship-wip), the dungeon tricks
> named (tides = Coastal Reef, light = Crystal Cave; wind, ice from Acts 2-5 mechanics), number of save slots
> (5 per the Nov audit), "talk to villagers, take on quests". Remove any line the final build does not show.

**What's New** (168):
Welcome to Quest of Knowledge! Our first release: a five-act adventure with math battles for kindergarten to grade 6, in English and Japanese, with no ads or purchases.

**Support URL**: `https://<host>/quest-of-knowledge/support` (BLOCKERS B-2)
**Marketing URL** (optional): leave empty.
**Privacy policy URL**: `https://<host>/quest-of-knowledge/privacy` (BLOCKERS B-2)

---

## 日本語 (Japanese localisation)

Tone: JRPG-style headline, then plain words for parents. The app's own Japanese title is ちしきのぼうけん
(kanji form 知識の冒険 inside the game).

**名前 Name** (8/30): `ちしきのぼうけん`
Alternative (bilingual, 27/30): `ちしきのぼうけん Quest of Knowledge`

**サブタイトル Subtitle** (10/30): `算数で戦う冒険RPG`
Alternatives: `答えて戦う、算数のRPG` (12) · `幼稚園〜小6の算数クイズRPG` (15)

**プロモーションテキスト Promotional text** (80/170):
算数の問題に答えてモンスターと戦い、魔王に奪われた「知識」を取りもどせ！ 全5章の冒険。学年は幼稚園から小学6年生まで選べます。広告・課金・アカウント登録なし。

**キーワード Keywords** (94/100 bytes):
`さんすう,計算ドリル,かけ算,わり算,算数クイズ,小学生,知育ゲーム,RPG`
(Two-character words such as 算数, 九九, 分数 are left out because Apple asks for keywords longer than two
characters; whether that rule applies to Japanese is a GUESS. 算数 is still matched through the subtitle.)

**説明 Description** (684/4,000):

「ちしきのぼうけん」は、答えて戦うファンタジーRPGです。

魔王によって、世界から「知識」が奪われました。エルドラビアの大いなるクリスタルは5つのかけらに砕け、本は白紙になってしまいました。ひとりの若き勇者が、光を取りもどす旅に出ます。

フィールドを歩き、村人と話し、クエストを受け、洞窟や森、鉱山、遺跡、そしてしかけだらけの城へ。モンスターが現れると、算数の問題も現れます。正しく答えれば攻撃！ 敵の攻撃のときに答えれば、ひらりとかわせます。

■ 学年に合わせて学べる
・幼稚園から小学6年生まで学年を選べます。あとから「設定」でいつでも変更できます。
・問題は学年に合わせて出題されます（数のかぞえ方、たし算・ひき算、かけ算・わり算、分数、小数など）。
・4つの答えから選ぶか、数字キーで入力して答えます。
・まちがえると少しダメージを受けますが、先に進めなくなることはありません。制限時間はオフにできます。

■ 本格的な冒険
・全5章。グリーンホロウ村から魔王の城まで、たくさんの町とダンジョンを旅します。
・ダンジョンごとに、潮の満ち引き、光、風、氷などのしかけがあります。
・ボス戦、宝箱、新しい装備、歩いた場所が自動で記録されるマップ。

■ 家族で安心
・日本語と英語に対応。日本語は漢字表記で、ふりがなのオン・オフを選べます。
・セーブデータは端末の中に5つまで保存。きょうだいでそれぞれの冒険を続けられます。
・広告なし、アプリ内課金なし、アカウント登録なし、チャットなし。
・インターネット接続なしで遊べます。データの収集は一切行いません。

> 「設定」 label: confirm the exact Japanese label of the Settings tab in the final build (せってい or 設定)
> and use it here.

**新機能 What's New** (70):
「ちしきのぼうけん」最初のバージョンです！ 全5章の冒険、幼稚園から小学6年生までの算数バトル、日本語と英語に対応。広告も課金もありません。

---

## Screenshot captions (if captions are used; 3-5 words, large type, no prices/ratings/"Kids")

| # | Scene | EN | JA |
|---|---|---|---|
| 1 | Title screen with hero | A quest of answers | こたえて進む冒険 |
| 2 | Battle with a question open | Answer to attack! | 答えてこうげき！ |
| 3 | New Game grade choice | Pick your grade, K to 6 | 幼稚園から小6まで |
| 4 | Greenhollow, talking to a villager | Meet villagers, take quests | 村人と話して旅立とう |
| 5 | Overworld coast / town | Five acts to explore | 全5章の大冒険 |
| 6 | Dungeon with its mechanic | Every dungeon has a trick | しかけだらけのダンジョン |
| 7 | Boss fight | Face mighty bosses | 強敵にいどめ |
| 8 | Settings (language, furigana, timer) | English, Japanese, furigana | 日本語・英語・ふりがな |

## Sources
- [Platform version information (promo 170, description 4,000, keywords 100 bytes, What's New 4,000)](https://www.developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information)
- [App information (name 30, subtitle 30, content rights, category)](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information)
- [App Review Guidelines 2.3.7, 2.3.8](https://developer.apple.com/app-store/review/guidelines/)
