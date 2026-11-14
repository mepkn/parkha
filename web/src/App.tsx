import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import { DialogHost } from "@/components/DialogHost";
import { Spinner } from "@/components/ui/spinner";
import { SignInPage } from "@/pages/SignInPage";
import { WorkspacePage } from "@/pages/WorkspacePage";

export default function App() {
  return (
    <>
      <DialogHost />
      <AuthLoading>
        <div className="grid min-h-screen place-items-center">
          <Spinner className="size-6 text-primary" />
        </div>
      </AuthLoading>
      <Unauthenticated>
        <SignInPage />
      </Unauthenticated>
      <Authenticated>
        <WorkspacePage />
      </Authenticated>
    </>
  );
}
