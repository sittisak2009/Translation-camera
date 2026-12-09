# แปลด้วยกล้อง (โฮสต์เอง ผู้ใช้ไม่ต้องใส่คีย์)

คีย์ถูกเก็บบนเซิร์ฟเวอร์เท่านั้น หน้าเว็บส่งแค่ภาพกับภาษาปลายทางมาที่ /api/translate

## ขึ้นเว็บที่ Render
1. สร้าง API key ที่ console.anthropic.com
2. อัปโหลดโฟลเดอร์นี้ขึ้น GitHub
3. Render: New > Web Service > เลือก repo นี้
   - Build Command: npm install
   - Start Command: npm start
   - Environment: ANTHROPIC_API_KEY = คีย์ของคุณ
4. เปิดลิงก์ https ที่ Render ให้ (กล้องมือถือต้องใช้ https)

## ตัวเลือก (Environment)
- DAILY_TOTAL  จำนวนครั้งแปลสูงสุดต่อวันทั้งเว็บ (ค่าเริ่มต้น 20000) ใช้คุมค่าใช้จ่าย
- DAILY_PER_IP จำนวนครั้งต่อวันต่อผู้ใช้ (2000)
- RATE_PER_MIN จำนวนครั้งต่อนาทีต่อผู้ใช้ (80)
- MODEL        ค่าเริ่มต้น claude-haiku-5-5

## รันในเครื่อง
ANTHROPIC_API_KEY=คีย์ของคุณ npm start แล้วเปิด http://localhost:3000

ห้ามใส่คีย์ลงในไฟล์ index.html หรือ commit ขึ้น GitHub

## หมายเหตุ
index.html เป็นไฟล์เดียวกับ studio27f-camera-translator.html เลือกวิธีแปลเองอัตโนมัติ:
- เปิดผ่านเซิร์ฟเวอร์นี้ (มี /healthz) ใช้ /api/translate ไม่ต้องใส่คีย์
- เปิดเป็นไฟล์ในเครื่อง จะขึ้นช่องให้ใส่ API key
- เปิดในหน้า Claude ใช้ Claude ของผู้ดูโดยไม่ต้องใส่คีย์

สร้างโดย STUDIO27F
