# 함뜨 프런트엔드 개발 가이드

## 기술 스택

- React Native `0.83.10`, React `19.2.0`
- Expo SDK `55`, EAS Build/Submit
- TypeScript `5.9`
- React Navigation `7`
- TanStack Query `5`
- Zustand `5` + SecureStore / AsyncStorage
- Axios
- React Native Paper
- React Native Firebase Messaging

## 개발 환경 준비

### 요구 사항

- Node.js 20
- Yarn
- Xcode 및 CocoaPods (iOS 네이티브 빌드)
- Android Studio (Android 빌드 시)

### 설치

```bash
git clone https://github.com/Hamddu/hamddu-frontend.git
cd hamddu-frontend
yarn install
```

API 주소를 바꿔야 할 때만 프로젝트 루트에 `.env.local`을 만듭니다.

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:3000
```

환경 변수가 없으면 운영 API인 `https://api.hamddu.online`을 사용합니다.

## 실행

이 프로젝트는 React Native Firebase와 커스텀 iOS 네이티브 모듈을 사용하므로 **Expo Go에서는 전체 기능을 실행할 수 없습니다.** 개발 빌드 또는 네이티브 빌드를 사용하세요.

### iOS 시뮬레이터

```bash
yarn install
cd ios && pod install && cd ..
yarn ios
```

### iPhone 실기기

1. `ios/app.xcworkspace`를 Xcode에서 엽니다.
2. `app` 타깃의 **Signing & Capabilities**에서 개발 Team을 선택합니다.
3. iPhone을 연결하고 개발자 모드를 활성화합니다.
4. 아래 명령을 실행하고 연결된 기기를 선택합니다.

```bash
npx expo run:ios --device
```

Firebase 설정이나 네이티브 의존성이 변경되면 앱을 다시 빌드해 설치해야 합니다.

### Metro만 실행

이미 개발 빌드가 설치되어 있다면 다음 명령으로 번들러만 실행할 수 있습니다.

```bash
yarn start --clear
```

### Android

```bash
yarn android
```

Android 빌드에는 Firebase 프로젝트의 `google-services.json`이 별도로 필요합니다.

## 품질 확인

변경 후 TypeScript 검사와 자동 테스트를 실행하세요.

```bash
yarn typecheck
yarn test:ci
npx expo-doctor
```

네이티브 기능, 로그인, 이미지 업로드, 알림을 수정했다면 시뮬레이터뿐 아니라 실기기에서도 확인해야 합니다. 릴리스 전 점검 항목은 [`docs/frontend-release-checklist.md`](frontend-release-checklist.md)를 참고하세요.

## 빌드 및 App Store 배포

EAS 인증 후 production 프로필로 빌드하고 제출합니다.

```bash
npx eas-cli build --platform ios --profile production
npx eas-cli submit --platform ios --profile production
```

`eas.json`의 production 빌드는 빌드 번호를 자동 증가시키며, 앱 버전은 EAS 원격 설정을 기준으로 관리합니다.

## 프로젝트 구조

```text
hamddu-frontend/
├── App.tsx                 # 앱 진입점과 내비게이션
├── src/
│   ├── api/                # 인증·사용자 API와 Axios 클라이언트
│   ├── components/         # 공용 UI 컴포넌트
│   ├── hooks/              # 게시글·댓글·로그인·진도 관련 훅
│   ├── screens/            # 앱 화면
│   ├── services/           # 도메인 API, 이미지, 알림 서비스
│   ├── store/              # Zustand 상태 저장소
│   ├── types/              # 내비게이션 타입
│   └── utils/              # 공용 유틸리티
├── assets/                 # 이미지, SVG, Lottie 리소스
├── ios/                    # iOS 네이티브 프로젝트
├── landing/                # 소개 및 개인정보 처리방침 웹 페이지
├── worker/                 # Cloudflare R2 이미지 업로드 Worker
├── docs/                   # 릴리스·QA·UX 문서
├── app.json                # Expo 앱 설정
├── eas.json                # EAS 빌드·제출 설정
└── package.json
```

## 인증과 데이터 흐름

- Google/Naver 로그인은 인앱 브라우저 OAuth 후 `hamddu://auth/success`로 복귀합니다.
- Apple 로그인은 iOS 네이티브 인증 결과를 백엔드에 전달합니다.
- 모바일 로그인 세션은 SecureStore에 저장됩니다. 기존 AsyncStorage 세션은 앱에서 이전합니다.
- API가 `401`을 반환하면 액세스 토큰을 한 번 갱신한 뒤 원래 요청을 재시도합니다.
- 이미지 업로드 전 긴 변을 최대 1200px로 줄이고 JPEG 품질 `0.75`로 압축합니다.
- 알림 권한 승인 후 FCM 토큰을 백엔드에 등록합니다.

## 주요 설정 파일

- `app.json`: 앱 이름, 번들 ID, 권한, 딥 링크, Expo 플러그인
- `eas.json`: 시뮬레이터·개발·미리보기·운영 빌드 프로필
- `GoogleService-Info.plist`: iOS Firebase 설정
- `ios/app/PrivacyInfo.xcprivacy`: iOS Privacy Manifest
- `src/constants/legal.ts`: 약관 및 개인정보 처리방침 링크

## 문제 해결

### 네이티브 모듈을 찾지 못하는 경우

Expo Go가 아닌 개발 빌드를 사용하고, 의존성 또는 `app.json` 플러그인이 바뀌었다면 네이티브 앱을 다시 빌드하세요.

### iOS 빌드 서명 오류

Xcode의 `Signing & Capabilities`에서 Team과 번들 ID `com.hamddu.app`을 확인하세요. 실기기에서는 개발자 모드와 개발자 인증서 신뢰 설정도 필요합니다.

### 로그인 후 앱으로 돌아오지 않는 경우

앱 스킴이 `hamddu`인지, 백엔드 OAuth 콜백이 `hamddu://auth/success`로 리디렉션하는지 확인하세요.

### API 연결 오류

`EXPO_PUBLIC_API_URL` 값과 서버의 CORS·모바일 네트워크 접근 가능 여부를 확인한 뒤 Metro 캐시를 지우고 다시 실행하세요.

```bash
yarn start --clear
```

## 관련 문서

- [프런트엔드 릴리스 체크리스트](frontend-release-checklist.md)
- [프런트엔드 릴리스 QA 시트](frontend-release-qa-sheet.md)
- [Nielsen UX 감사](nielsen-ux-audit.md)
- [모바일 인증 리프레시 연동](backend-auth-mobile-refresh.md)

## 라이선스

저장소에 별도 라이선스 파일이 없습니다. 배포 및 재사용 조건은 프로젝트 소유자에게 확인하세요.
