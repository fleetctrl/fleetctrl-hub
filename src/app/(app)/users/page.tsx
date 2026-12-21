import PageWrapper from "@/components/page-wrapper";
import { UsersPage } from "@/features/auth/ui";

export default function Users() {
  return (
    <PageWrapper siteHeader={<span className="text-sm font-medium">Users</span>}>
      <UsersPage />
    </PageWrapper>
  );
}
