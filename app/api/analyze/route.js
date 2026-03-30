import { GoogleGenerativeAI } from "@google/generative-ai";

export async function POST(request) {
  try {
    const { text } = await request.json();
    
    let apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "서버에 API 키 설정이 누락되어 있습니다." }), { status: 500, headers: {'Content-Type': 'application/json'} });
    }
    apiKey = apiKey.trim(); // 공백이나 줄바꿈 실수 원천 차단

    // 1. 원장님의 API Key로 접속 권한이 있는 구글 모델 목록을 전부 스캔합니다.
    const modelsRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
    const modelsData = await modelsRes.json();

    if (modelsData.error) {
      return new Response(JSON.stringify({ error: `[구글 API 권한 에러]: ${modelsData.error.message} (구글 클라우드에서 API키를 새로 발급해보세요)` }), { status: 400, headers: {'Content-Type': 'application/json'} });
    }

    if (!modelsData.models || modelsData.models.length === 0) {
      return new Response(JSON.stringify({ error: "해당 API 키로 사용할 수 있는 AI 모델이 구글 서버에 없습니다." }), { status: 400, headers: {'Content-Type': 'application/json'} });
    }

    // 2. 텍스트 생성이 가능한 모델만 추려냅니다.
    const availableModels = modelsData.models
      .filter(m => m.supportedGenerationMethods?.includes("generateContent"))
      .map(m => m.name.replace("models/", ""));
      
    if (availableModels.length === 0) {
      return new Response(JSON.stringify({ error: "이 API 키로는 텍스트 요약 지원 모델에 접근할 수 없습니다." }), { status: 400, headers: {'Content-Type': 'application/json'} });
    }

    // 3. 가장 빠르고 좋은 모델을 우선순위로 자동 선택합니다 (권한 막히면 다음 모델로 패스!)
    let selectedModel = availableModels[0];
    if (availableModels.includes("gemini-1.5-flash")) selectedModel = "gemini-1.5-flash";
    else if (availableModels.includes("gemini-1.5-pro")) selectedModel = "gemini-1.5-pro";
    else if (availableModels.includes("gemini-2.0-flash")) selectedModel = "gemini-2.0-flash";
    else if (availableModels.includes("gemini-pro")) selectedModel = "gemini-pro";

    // 4. 안전하게 확인된 자동 선택 모델로 처리 시작
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: selectedModel });
    
    const prompt = `
당신은 한의원 진료 상담 내용을 듣고 핵심만 요약하는 한의원 실장입니다.
제공된 아래의 진료 대화록 또는 EMR 차트 텍스트를 철저하게 분석하여 '내원안내문' 작성에 필요한 다음 5가지 속성(시기, 기간, 빈도, 치료방법, 코멘트)을 **절대 누락시키지 말고 반드시 추출**하세요.
출력은 **반드시 JSON 형식**으로만 반환해야 합니다. 다른 문장은 덧붙이지 마세요.

[분석할 텍스트]:
${text}

[JSON 출력 단일 객체 양식 (키 이름 반드시 영문으로 고정, 값은 반드시 한글로 기재, 속성 빈값 금지)]:
{
    "transcript": "(입력된 텍스트 원본을 기반으로 상담 내용을 보기 좋게 정리해서 기록)",
    "period": "(텍스트 중 '급성'이라는 언급이 있으면 무조건 '급성기', 만성이면 '만성기' 등으로 기재. 없으면 맥락상 유추하여 적으세요)",
    "duration": "(예: 4, 1~2 등. 숫자나 '~' 기호 위주로 기재. '2주에서 3주'는 '2~3' 등으로 변환 추출)",
    "frequency": "(예: 매일, 1~2 등. 빈도를 추출. '주 3에서 4'는 '3~4' 등으로 변환 추출)",
    "methods": ["침", "약침", "추나", "한약", "물리치료" 중 텍스트에 등장하는 치료 방식 모두를 배열로 나열. 없으면 빈 배열이 아니라 유추해서라도 넣으세요.],
    "comment": "(대화에서 유추한 환자의 명확한 진단명(예: 디스크, 협착증, 근육통, 염좌 등)을 반드시 **진단명** 처럼 앞뒤에 별표 두 개를 붙여 강조하고, 이어서 작성하는 당부/주의사항 1문장)"
}
`;
    
    const result = await model.generateContent(prompt);
    let outputText = await result.response.text();
    outputText = outputText.replace(/```json/g, '').replace(/```/g, '').trim();
    const data = JSON.parse(outputText);
    
    return new Response(JSON.stringify(data), { status: 200, headers: {'Content-Type': 'application/json'} });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: {'Content-Type': 'application/json'} });
  }
}
