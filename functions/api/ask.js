/**
 * Cloudflare Pages Functions: /api/ask
 * 텍스트 및 판독지 이미지(멀티모달) 분석 지원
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
        const { systemPrompt, userQuery, imageBase64, imageMimeType } = body;

        if ((!userQuery || typeof userQuery !== 'string') && !imageBase64) {
            return new Response(
                JSON.stringify({ error: '질문 내용이나 판독지 사진이 비어 있습니다.' }),
                { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
        }

        // Red Flag AI 정밀 판정 지침 자동 추가
        const enhancedSystemPrompt = `${systemPrompt || ''}

[응급 신호 판정 규칙]
- 사용자의 입력 내용(텍스트 또는 이미지) 중 대소변 장애, 회음부 감각 저하, 발목·다리 힘 빠짐(마비) 등 실제 응급 신경 압박 증상이 '있다고 호소하는 경우'에만 응답 맨 마지막 줄에 [[RED_FLAG:TRUE]]를 적으세요.
- "마비는 없습니다", "대소변은 정상입니다" 같은 부정 표현이거나 단순 위험 신호 안내일 경우에는 반드시 [[RED_FLAG:FALSE]]를 적으세요.`;

        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

        // 텍스트와 이미지 파트 조합
        const parts = [];
        if (userQuery && userQuery.trim()) {
            parts.push({ text: userQuery });
        } else {
            parts.push({ text: '첨부된 척추 검사 결과지(MRI/CT/X-ray 판독지) 이미지를 읽고, 환자 눈높이에서 쉽게 설명해 주세요.' });
        }
        if (imageBase64 && imageMimeType) {
            parts.push({
                inlineData: {
                    mimeType: imageMimeType,
                    data: imageBase64
                }
            });
        }

        const payload = {
            contents: [{ parts }],
            systemInstruction: { parts: [{ text: enhancedSystemPrompt }] },
            generationConfig: {
                temperature: 0.3,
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
        const rawText = result.candidates?.[0]?.content?.parts?.[0]?.text || '';

        const isRedFlag = /\[\[RED_FLAG:TRUE\]\]/i.test(rawText);
        const cleanText = rawText.replace(/\[\[RED_FLAG:(TRUE|FALSE)\]\]/gi, '').trim();

        return new Response(
            JSON.stringify({ text: cleanText, isRedFlag }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
    } catch (err) {
        return new Response(
            JSON.stringify({ error: '요청 처리 중 오류가 발생했습니다.', detail: err.message }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}
