# Logos Architect

신비주의·우주론·철학에서 영감을 받은 태그 기반 단어 사전 및 랜덤 작명 웹 애플리케이션입니다. 태그와 검색어로 단어를 탐색하고, 선택한 조건에 맞는 이름을 생성할 수 있습니다.

## 시스템 구성도

![Logos Architect 시스템 구성도](./system-architecture.png)

사용자 브라우저는 Render Web Service 한 개에 접속합니다. 이 서비스가 React + Vite 웹 화면과 Fastify API를 함께 제공하며, API는 MongoDB Atlas의 `words` 데이터를 조회합니다. 편집 가능한 원본은 [system-architecture.drawio](./system-architecture.drawio)입니다.

## 기술 스택

- 프론트엔드: React, Vite, Tailwind CSS
- 백엔드: Node.js, Fastify (TypeScript)
- 데이터베이스: MongoDB Atlas
- 배포: Render Web Service

## 시작하기

```sh
npm run dev     # 서버와 Vite 개발 서버 함께 실행
npm run build   # 클라이언트와 서버 빌드
npm start       # 빌드 결과 실행
npm test        # 서버 테스트
npm test --prefix client   # 클라이언트 테스트
```

`MONGODB_URI` 등 환경변수는 로컬에서 `server/.env`로 관리합니다. 자세한 설정은 [Render 배포 가이드](./docs/deployment/RENDER_DEPLOYMENT.md)를 참고하세요.

## 임베딩 및 의미 기반 태그 검색

- [임베딩 전처리 및 운영 가이드](./docs/api/EMBEDDING_GUIDE.md)
- [태그 벡터 검색 API 명세](./docs/api/SEMANTIC_TAG_SEARCH_API.md)

## 문서

- [프로젝트 문서](./docs/README.md)
- [API 참조](./docs/api/README.md)
- 실행 중인 서버의 `/docs/`에서 Swagger UI를 확인할 수 있습니다.
