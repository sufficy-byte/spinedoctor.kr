/**
 * Cloudflare Pages Functions: /api/ask
 * 브라우저에서 API 키가 노출되지 않도록 환경변수(GEMINI_API_KEY)로
 * Gemini API를 대신 호출해 주는 서버리스 중계 코드입니다.
 */

export async function onRequestPost(context) {
    const { request, env } = context;

    // 1. 환경변수에 GEMINI_API_KEY가 설정되어 있는지 확인
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey) {
        return new Response(
            JSON.stringify({ error: '서버에 GEMINI_API_KEY 환경변수가 설정되지 않았습니다.' }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }

    try {
        // 2. 프론트엔드에서 보낸 systemPrompt, userQuery 파싱
        const body = await request.json();
        const { systemPrompt, userQuery } = body;

        if (!userQuery || typeof userQuery !== 'string') {
            return new Response(
                JSON.stringify({ error: '질문 내용이 비어 있습니다.' }),
                { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
        }

        // 3. Gemini API 호출
        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

        const payload = {
            contents: [{ parts: [{ text: userQuery }] }],
            systemInstruction: systemPrompt
                ? { parts: [{ text: systemPrompt }] }
                : undefined,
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
            return new Response(
                JSON.stringify({ error: `Gemini API 오류: ${apiResponse.status}`, detail: errText }),
                { status: apiResponse.status, headers: { 'Content-Type': 'application/json' } }
            );
        }

        const result = await apiResponse.json();
        const text = result.candidates?.[0]?.content?.parts?.[0]?.text || '';

        // 4. 결과만 깔끔하게 프론트엔드로 반환
        return new Response(
            JSON.stringify({ text }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
    } catch (err) {
        return new Response(
            JSON.stringify({ error: '요청 처리 중 오류가 발생했습니다.', detail: err.message }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
}