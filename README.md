# 圧雪マップ

雪上車で圧雪するときに使う、iPhone向けの地図アプリです。野沢温泉のコースを地図に出し、GPSで走った跡と圧雪した範囲を記録します。

## 使い方

1. iPhoneのSafariで、公開ページを開きます。
2. 共有ボタンから「ホーム画面に追加」を選びます。
3. 追加した「圧雪マップ」のアイコンから開き、位置情報を許可します。

一度開けば、電波のない所でも使えます。

## データの保存先

走行記録、日報、無線番号などの入力は、使っている端末の中だけに保存されます。サーバーには送りません。このリポジトリに、実際の名前や無線番号を入れないでください。アプリに入っている名前と番号は見本です。

## 直すとき

ビルドは不要です。ファイルを変えたら、`sw.js` の `V` の数字を一つ上げてください。上げないと、端末に保存された古い版が使われ続けます。

`map-data.js` と `terrain.jpg` は、`tools/build-map-data.py` で作りました。

## 使っているデータ

- コース、リフト、支柱：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）。Overture Maps 2026-12-16.0 から取得
- 標高：SRTM（Terrain Tiles）
- 数字の書体：Barlow Semi Condensed（SIL Open Font License 1.1、`figures-LICENSE.txt`）
