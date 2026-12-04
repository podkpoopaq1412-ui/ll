# Bedrock Studio (Android)

อัปขึ้น GitHub แล้วมันจะ build เป็น `.apk` ให้เองอัตโนมัติ ไม่ต้องลง Android Studio

## วิธีอัป (ครั้งแรก)
1. สร้าง repo ใหม่บน GitHub (public หรือ private ก็ได้)
2. แตก zip นี้ แล้ว push ทั้งหมดขึ้น repo (branch ชื่อ `main`)
3. ไปแท็บ **Actions** ของ repo → จะเห็น workflow "Build Android APK" รันอยู่ (รอ ~5-10 นาที)
4. รันเสร็จ กดเข้า run นั้น เลื่อนลงไปที่ **Artifacts** → โหลดไฟล์ `bedrock-studio-vXX.zip` มาแตก จะได้ `app-debug.apk`
5. ส่งเข้ามือถือ Android แล้วกดติดตั้ง (ต้องเปิด "อนุญาตติดตั้งจากแหล่งอื่น/ไม่รู้จัก" ในตั้งค่าก่อน)

## จะออกรุ่นใหม่ทีหลัง
แก้โค้ดในโฟลเดอร์ `bedrock-studio/` ตามปกติ แล้ว**แก้เลข `version` ใน `package.json`** เป็นรุ่นใหม่ (เช่น `1.10.0` → `1.11.0`) ก่อน push ทุกครั้ง — ตัวแอปจะโชว์เลขนี้เป็นเวอร์ชั่น ส่วนเลขข้างในของ Android (versionCode) workflow จัดการเพิ่มให้เองอัตโนมัติ ไม่ต้องยุ่ง

## แก้ชื่อแอป/ไอดีแอป
ถ้าจะเอาไปลง Play Store จริงจัง ต้องเปลี่ยน `appId` ใน `capacitor.config.json` จาก `com.bedrockstudio.app` เป็นของตัวเอง (ห้ามซ้ำกับแอปอื่นในโลก)
