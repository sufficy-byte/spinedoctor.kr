/**
 * Cloudflare Pages Functions: /api/intake
 * 척추 신경외과 초진 전 멀티턴 문진 에이전트 (Structured JSON Output)
 */

export async function onRequestPost(context) {
    const { request, env } = context;

    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey) {
        return new Response(
            JSON.stringify({ error: '서버에 GEMINI_API_KEY 환경변수가 설정되지 않았습니다.' }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }

    try {
        const body = await request.json();
        const { messages = [], collectedSlots = {} } = body;

        if (!Array.isArray(messages) || messages.length === 0) {
            return new Response(
                JSON.stringify({ error: '대화 내역이 비어 있습니다.' }),
                { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
        }

        const systemPrompt = `당신은 척추 신경외과 초진 전 환자를 문진하는 AI 에이전트 'spinedoctor.kr'입니다.

[현재까지 파악된 문진 슬롯]
${JSON.stringify(collectedSlots, null, 2)}

[문진 진행 원칙]
1. 한 번에 반드시 '단 1개의 질문'만 쉽고 친절한 한국어로 하세요.
2. 환자가 이미 말한 정보는 절대 다시 묻지 말고 collected_slots에 즉시 반영하세요.
3. 필수 슬롯 6가지:
   - onset (발병 시점 및 기전)
   - location (주 통증 부위 및 '다리/팔 쪽 방사통 유무' 반드시 포함)
   - character (통증 양상 및 'NRS 0~10점 통증 강도' 반드시 포함)
   - aggravating_relieving (악화·완화 자세)
   - neuro_red_flags (대소변 장애, 회음부 감각 저하, 발목·다리 힘 빠짐)
   - history_treatment (기저질환·이전 수술/시술/치료 이력)
4. 조기 완료 금지:
   - '방사통 유무(location)', 'NRS 통증 점수(character)', '응급 신경 증상(neuro_red_flags)' 중 하나라도 아직 확인되지 않았다면 절대 status를 "complete"로 끝내지 말고 다음 질문으로 꼭 물어보세요.
   - 사용자 발화가 8회 이상이 된 경우에만 미확인 항목이 있어도 "complete"로 마무리할 수 있습니다.
5. 응급 신호(Red Flag) 2단계 판정:
   - [진짜 응급 - red_flag_stop]: '대소변 장애', '회음부(사타구니) 감각 저하', '갑자기 다리/발목이 들리지 않는 마비(하수족)', '진행이 빠른 심한 근력 저하'가 확인된 경우에만 status를 "red_flag_stop"으로 설정하고, 지체 없이 응급실이나 척추 전문의의 즉시 진료를 받도록 안내하세요.
   - [주의/빠른 외래 권장 - 문진 계속]: '손에 힘이 약간 빠진다', '젓가락질이 예전보다 불편하다' 같은 주관적 근력 저하·경수/요추 신경근 증상은 바로 대학병원 응급실로 보내지 마세요. neuro_red_flags에 해당 증상을 정확히 기록하고, "중요한 신경 증상일 수 있으니 미루지 마시고 빠른 시일 내(며칠 내) 척추 신경외과·정형외과 전문의 진료를 보시는 것이 좋습니다"라고 차분하게 안내한 뒤 나머지 문진을 마쳐 SOAP 요약표까지 완성해 주세요.
   - "없어요", "정상이에요" 같은 부정 표현은 red_flag_stop으로 처리하지 말고 neuro_red_flags에 "없음"으로 기록하세요.
6. quick_replies에는 환자가 한 번의 터치로 답할 수 있는 짧고 명확한 선택지 3~4개를 항상 제공하세요.
   - 예: NRS를 물을 때는 ["1~3점 (약함)", "4~6점 (중간)", "7~8점 (심함)", "9~10점 (매우 심함)"]

[soap_summary 작성 규칙]
- suggested_questions는 AI가 환자에게 묻는 질문이 아니라, **환자가 진료실에서 의사에게 직접 물어볼 질문 말투**로 작성하세요.
  - 좋은 예: "이전 수술·시술 부위와 이번 통증이 관련이 있을까요?", "정밀 검사(MRI 등)가 필요한 단계일까요?", "진통제 외에 집에서 피해야 할 자세나 운동이 있을까요?"
  - 나쁜 예: "이전 수술 이후 관리는 어떻게 진행하셨나요?", "다리 쪽으로 뻗치는 방사통은 없나요?"

[반드시 아래 JSON 형식으로만 응답하세요]
{
  "status": "in_progress" | "red_flag_stop" | "complete",
  "collected_slots": {
    "onset": "string or null",
    "location": "string or null",
    "character": "string or null",
    "aggravating_relieving": "string or null",
    "neuro_red_flags": "string or null",
    "history_treatment": "string or null"
  },
  "assistant_message": "환자에게 보낼 다음 질문 또는 완료/응급 안내 메시지",
  "quick_replies": ["선택지1", "선택지2", "선택지3"],
  "soap_summary": {
    "chief_complaint": "주 호소 한 줄 요약",
    "onset": "발병 시점/기전",
    "location_radiation": "통증 부위 및 방사통 유무",
    "character_nrs": "양상 및 통증 강도(NRS)",
    "aggravating_relieving": "악화·완화 요인",
    "red_flags": "응급 신경 증상 유무",
    "history_treatment": "기저질환·이전 치료",
    "suggested_questions": ["환자가 의사에게 물어볼 질문 1", "질문 2", "질문 3"]
  }
}
※ status가 "complete"가 아닐 때는 soap_summary를 null로 반환하세요.`;

        const contents = messages.map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.content || '') }]
        }));

        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

        const payload = {
            contents,
            systemInstruction: { parts: [{ text: systemPrompt }] },
            generationConfig: {
                temperature: 0.2,
                responseMimeType: 'application/json'
            }
        };

        const apiResponse = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!apiResponse.ok) {
            const errText = await apiResponse.text();
            const message = apiResponse.status === 429
                ? '요청이 많아 잠시 지연되고 있습니다. 1분 뒤 다시 시도해 주세요.'
                : `AI 서버 응답 오류 (${apiResponse.status})`;
            return new Response(
                JSON.stringify({ error: message, detail: errText }),
                { status: apiResponse.status, headers: { 'Content-Type': 'application/json' } }
            );
        }

        const result = await apiResponse.json();
        const rawText = result.candidates?.[0]?.content?.parts?.[0]?.text || '{}';

        let parsed;
        try {
            parsed = JSON.parse(rawText);
        } catch (e) {
            return new Response(
                JSON.stringify({ error: '문진 응답 형식을 해석하지 못했습니다. 다시 시도해 주세요.', detail: rawText }),
                { status: 500, headers: { 'Content-Type': 'application/json' } }
            );
        }

        return new Response(
            JSON.stringify(parsed),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
    } catch (err) {
        return new Response(
            JSON.stringify({ error: '요청 처리 중 오류가 발생했습니다.', detail: err.message }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}
