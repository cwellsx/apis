using Core.Loader;
using ICSharpCode.Decompiler.Metadata;
using System;
using System.Threading.Tasks;

namespace Core.Decompiler
{
    internal sealed class AssemblyResolver : IAssemblyResolver, ILoader<PEFile>
    {
        ILoaded<PEFile> _loadedAssemblies;

        public AssemblyResolver(ILoaded<PEFile> loadedAssemblies)
        {
            _loadedAssemblies = loadedAssemblies;
        }

        public PEFile ReadAssemblyFromPath(string fileName, byte[] bytes)
        {
            using var stream = new System.IO.MemoryStream(bytes, writable: false);
            return new PEFile(
                fileName,
                stream,
                System.Reflection.PortableExecutable.PEStreamOptions.PrefetchEntireImage);
        }

        internal PEFile? Resolve(Loader.AssemblyReference assemblyReference)
        {
            _loadedAssemblies.TryGetAssembly(assemblyReference, this, out var peFile);
            return peFile;
        }

        public MetadataFile? Resolve(IAssemblyReference reference)
        {
            var assemblyReference = new Loader.AssemblyReference(reference);
            _loadedAssemblies.TryGetAssembly(assemblyReference, this, out var peFile);
            if (peFile == null)
            {
                throw new ResolutionException(reference, null, null);
            }
            return peFile;
        }

        public Task<MetadataFile?> ResolveAsync(IAssemblyReference reference)
        {
            return Task.FromResult(Resolve(reference));
        }

        public MetadataFile? ResolveModule(MetadataFile mainModule, string moduleName)
        {
            throw new Exception("Not implemented");
        }

        public Task<MetadataFile?> ResolveModuleAsync(MetadataFile mainModule, string moduleName)
        {
            return Task.FromResult(ResolveModule(mainModule, moduleName));
        }

        public IDisposable? BeginSnapshot()
        {
            return null;
        }
    }
}
